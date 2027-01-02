-- supabase/migrations/20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera.sql
--
-- cambia: public._conta_recorrido_docs(uuid) · prueba: supabase/staging/sql/20270102_3lkfl1_rec2_aviso_prueba.sql
-- cambia: public.conta_recorrido_leer(uuid) · prueba: supabase/staging/sql/20270102_3lkfl1_rec2_aviso_prueba.sql
--
-- REC2 · LA REGLA (Julio, 02/01/2027): «Si está activo, si paga cuota, tiene que tener carpeta, sumied y cegid. Y que todo se procese. Del resto que salga fuera de esa condición
-- vamos filtrando». Hoy, el que no la cumplía no salía en ningún sitio si no mandaba nada.
--   · _conta_recorrido_obligados: los clientes activos (la regla del CRM: cuota viva o pago cada mes), con su empresa y qué les falta: empresa en Sumied, carpeta en lectura, Cegid.
--   · La pantalla los separa del resto. Al resto se le puede filtrar, uno a uno y con nombre de quién lo hizo; se puede deshacer y los filtrados se siguen pudiendo ver.
--   · Un correo cada mañana, solo si hay algo: los obligados a los que les falta algo, quien tiene algo parado desde hace más de un día y las entradas que no se están mirando.
--   · Un hueco que no se veía: un documento copiado a la carpeta del cliente que no aparece en la que lee Sumied.
-- CAMBIA dos funciones que solo leen, con la misma firma (_conta_recorrido_docs, un tramo más; conta_recorrido_leer, tres datos más por cliente). AÑADE una tabla, cuatro funciones y
-- un reloj a las 6:45 UTC. No cambia ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera.down.sql

set local lock_timeout = '5s';

-- La de antes, guardada para la vuelta atrás.
select public._respaldar_funcion('public._conta_recorrido_docs(uuid)', '20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera');
select public._respaldar_funcion('public.conta_recorrido_leer(uuid)', '20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera');

create or replace function public._conta_recorrido_docs(p_cuenta uuid)
returns table (party_id uuid, company_id uuid, paso integer, fuente text, grupo text, tipo text, ref text, nombre text, detalle text, momento timestamptz, importe numeric, motivo text, n integer, enlace text)
language plpgsql stable security definer set search_path = public as $$
begin
  -- ── 1 · Recibido y no está en Sumied ──────────────────────────────────────────────────────────────────────────────────
  -- El correo del despacho (CTL1): una fila por cada adjunto que falta o, si falta el correo entero, una por el correo.
  return query
  select d.party_id, null::uuid, 1, 'correo'::text,
         case when d.estado in ('reintentar', 'mirando') then 'curso' when d.estado = 'otros' or d.motivo in ('automatico', 'despacho') then 'aparte' else 'falta' end,
         'correo'::text, d.gmail_id, coalesce(a.x ->> 'n', d.asunto, 'Correo sin asunto'), concat_ws(' · ', d.de, case when a.x is not null then d.asunto end), d.momento_at, null::numeric,
         case when a.x ->> 'm' is not null then 'adjunto:' || (a.x ->> 'm') else 'correo:' || coalesce(d.motivo, '') end, 1, b.correo
    from public.conta_drive_correo d
    join public.conta_crm_canal_buzon b on b.id = d.buzon_id
    left join lateral (select e.x from jsonb_array_elements(d.adjuntos) e(x) where d.estado in ('falta', 'otros') and e.x ->> 'e' in ('falta', 'a_mano', 'otro')) a on true
   where d.account_id = p_cuenta and d.estado in ('falta', 'otros', 'reintentar', 'mirando');

  -- WhatsApp (WAF1): un mensaje con ficheros, con los mismos estados y motivos que el correo. De la tabla y no de conta_drive_whatsapp_leer, que corta la lista.
  return query
  select d.party_id, null::uuid, 1, 'whatsapp'::text,
         case when d.estado in ('reintentar', 'mirando') then 'curso' when d.estado = 'otros' or d.motivo in ('automatico', 'despacho') then 'aparte' else 'falta' end,
         'whatsapp'::text, d.ref, coalesce(a.x ->> 'n', 'Mensaje con ficheros'), coalesce(d.nombre, d.contacto), d.momento_at, null::numeric,
         case when a.x ->> 'm' is not null then 'adjunto:' || (a.x ->> 'm') else 'correo:' || coalesce(d.motivo, '') end, 1, null::text
    from public.conta_drive_whatsapp d
    left join lateral (select e.x from jsonb_array_elements(d.adjuntos) e(x) where d.estado in ('falta', 'otros') and e.x ->> 'e' in ('falta', 'a_mano', 'otro')) a on true
   where d.account_id = p_cuenta and d.estado in ('falta', 'otros', 'reintentar', 'mirando');

  -- Las carpetas de Drive: lo último que se sabe de cada fichero.
  return query
  with ultimo as materialized (
    select distinct on (f.carpeta_id, f.drive_id) f.* from public.conta_drive_fichero f where f.account_id = p_cuenta order by f.carpeta_id, f.drive_id, f.visto_at desc
  )
  select null::uuid, f.company_id, 1, 'drive'::text,
         case when f.estado in ('error', 'no_se_lee') then 'falta' when f.estado = 'no_es_factura' and f.texto like 'La ha emitido el propio cliente%' then case when v.estado in ('lista', 'enviando') then 'curso' else 'falta' end
              else 'aparte' end,
         'drive'::text, f.id::text, coalesce(f.nombre, 'Fichero sin nombre'), f.ruta, coalesce(f.creado_en_drive, f.visto_at), nullif(v.venta ->> 'total', '')::numeric,
         case when f.texto like 'La ha emitido el propio cliente%' then
                case when v.id is null then 'Es una venta del propio cliente y no consta en sus libros.' when v.estado = 'propuesta' then 'Es una venta del propio cliente: falta darla por buena.'
                     else 'Es una venta del propio cliente, camino de sus libros' || coalesce(': ' || v.motivo, '.') end
              else coalesce(f.texto, 'Sin motivo apuntado.') end, 1,
         case when f.drive_id ~ '^[A-Za-z0-9_-]{10,100}$' then 'https://drive.google.com/file/d/' || f.drive_id || '/view' end
    from ultimo f
    left join public.conta_venta_papel v on v.fichero_id = f.id
   where f.estado in ('error', 'no_se_lee', 'no_es_factura', 'fuera', 'antiguo') and coalesce(v.estado, '') not in ('entrada', 'sin_pdf')
  union all
  -- Un PDF con varias facturas que no se sabe separar (o que espera a una persona).
  select null::uuid, r.company_id, 1, 'drive', 'falta', 'drive', r.id::text, coalesce(r.nombre, 'PDF con varias facturas'), r.ruta, coalesce(r.creado_en_drive, r.creado_en), null::numeric,
         coalesce(r.motivo, 'Trae varias facturas y no están separadas.'), 1, 'https://drive.google.com/file/d/' || r.drive_id || '/view'
    from public.conta_drive_reparto r
   where r.account_id = p_cuenta and r.estado in ('duda', 'a_mano', 'propuesto')
     and not exists (select 1 from ultimo u where u.carpeta_id = r.carpeta_id and u.drive_id = r.drive_id)
  union all
  -- Mandados a leer y sin volver: más de un día ya no es normal.
  select null::uuid, k.company_id, 1, 'drive', case when l.mandado_at < now() - interval '24 hours' then 'falta' else 'curso' end, 'drive', l.inbox_id::text, coalesce(l.fichero ->> 'nombre', 'Fichero de Drive'),
         l.fichero ->> 'ruta', l.mandado_at, null::numeric, case when l.mandado_at < now() - interval '24 hours' then 'Lleva más de un día leyéndose.' else 'Se está leyendo.' end, 1, null::text
    from public.conta_drive_lote l join public.conta_drive_carpeta k on k.id = l.carpeta_id where l.account_id = p_cuenta
  union all
  -- Lo que la última pasada vio y dejó para la siguiente: no se sabe el nombre, sí cuántos.
  select null::uuid, k.company_id, 1, 'drive', 'curso', 'drive', k.id::text, coalesce(k.nombre, 'Carpeta de Drive'), null::text, p.acabada_at, null::numeric, 'Ficheros que aún no se han mirado: van en las próximas pasadas.', p.quedan, null::text
    from public.conta_drive_carpeta k
    join lateral (select x.quedan, x.acabada_at from public.conta_drive_pasada x where x.carpeta_id = k.id and x.acabada_at is not null order by x.empezada_at desc limit 1) p on true
   where k.account_id = p_cuenta and k.activa and p.quedan > 0;

  -- Lo copiado a la carpeta de un cliente cuya carpeta Sumied no lee: está en Drive y no pasa de ahí. Con la contabilidad aquí o en otra cuenta, falta; sin ella, «guardado» (se
  -- enseña con su número y no cuenta como que falta). Lo que ya entró en la bandeja por otro lado, no. Y la cola de lo que aún no se ha podido copiar.
  return query
  select g.party_id, null::uuid, 1, g.origen, case when e.company_id is null then 'guardado' else 'falta' end, 'guardado'::text, g.id::text, g.nombre, g.ruta_drive, coalesce(g.guardado_at, g.creado_at), null::numeric,
         'Está guardado en su carpeta de Drive y Sumied no lee esa carpeta.'::text, 1, case when g.drive_id ~ '^[A-Za-z0-9_-]{10,100}$' then 'https://drive.google.com/file/d/' || g.drive_id || '/view' end
    from public.conta_drive_guardado g
    left join lateral (select c.id as company_id from public.conta_despacho_empresa d join public.company c on c.id = d.company_id and c.is_active where d.account_id = p_cuenta and d.party_id = g.party_id limit 1) e on true
   where g.account_id = p_cuenta and g.estado = 'guardado'
     and not exists (select 1 from public.conta_despacho_empresa d join public.conta_drive_carpeta k on k.company_id = d.company_id and k.activa where d.account_id = p_cuenta and d.party_id = g.party_id)
     and not exists (select 1 from public.document_inbox i where i.account_id = p_cuenta and i.sha256 = g.sha256 and i.status <> 'descartado')
  union all
  -- REC2 · Copiado a la carpeta del cliente y, un día después, sin aparecer entre lo que Sumied ha mirado en la que lee, que lo apunta todo, también lo que no lee: seguramente lee otra
  -- carpeta. Solo si esa lectura va al día: ha pasado después de copiarlo, sin fallo y sin dejar nada para luego.
  select g.party_id, k.company_id, 1, g.origen, 'falta', 'guardado', g.id::text, g.nombre, g.ruta_drive, g.guardado_at, null::numeric,
         'Está guardado en su carpeta de Drive y no aparece en la que lee Sumied: puede que lea otra carpeta.', 1, 'https://drive.google.com/file/d/' || g.drive_id || '/view'
    from public.conta_drive_guardado g
    join lateral (select q.company_id from public.conta_despacho_empresa d join public.conta_drive_carpeta q on q.company_id = d.company_id and q.activa and q.account_id = p_cuenta
                   where d.account_id = p_cuenta and d.party_id = g.party_id limit 1) k on true
   where g.account_id = p_cuenta and g.estado = 'guardado' and g.drive_id ~ '^[A-Za-z0-9_-]{10,100}$' and g.guardado_at < now() - interval '24 hours'
     and not exists (select 1 from public.conta_drive_carpeta q where q.company_id = k.company_id and q.activa
                       and (q.ultimo_fallo is not null or q.ultima_pasada_at is null or q.ultima_pasada_at < g.guardado_at
                            or coalesce((select x.quedan from public.conta_drive_pasada x where x.carpeta_id = q.id and x.acabada_at is not null order by x.empezada_at desc limit 1), 1) > 0))
     and not exists (select 1 from public.conta_drive_fichero f where f.company_id = k.company_id and split_part(f.drive_id, '#', 1) = g.drive_id)
     and not exists (select 1 from public.conta_drive_reparto r where r.company_id = k.company_id and r.drive_id = g.drive_id)
     and not exists (select 1 from public.conta_drive_lote l join public.conta_drive_carpeta q on q.id = l.carpeta_id where q.company_id = k.company_id and split_part(l.fichero ->> 'driveId', '#', 1) = g.drive_id)
     and not exists (select 1 from public.document_inbox i where i.account_id = p_cuenta and i.sha256 = g.sha256 and i.status <> 'descartado')
  union all
  select g.party_id, null::uuid, 1, g.origen, case when g.estado = 'saltado' then 'aparte' when g.estado = 'pendiente' and g.creado_at > now() - interval '24 hours' then 'curso' else 'falta' end, 'guardado', g.id::text, g.nombre,
         null::text, g.creado_at, null::numeric, coalesce(g.motivo, 'Espera a copiarse a su carpeta de Drive.'), 1, null::text
    from public.conta_drive_guardado g where g.account_id = p_cuenta and g.mensaje_id is null and g.estado in ('pendiente', 'error', 'saltado');

  -- La bandeja: el correo de facturas de cada empresa, el portal, lo subido a mano y las respuestas a «pedir la factura». Lo de Drive ya está arriba.
  return query
  select null::uuid, i.company_id, 1, public._conta_recorrido_fuente(i.channel, i.email_id),
         case when i.status = 'no_es_factura' or coalesce(i.doc_kind, 'factura') not in ('factura', 'ticket') then 'aparte' when i.status in ('recibido', 'leyendo') and i.updated_at > now() - interval '1 hour' then 'curso' else 'falta' end,
         'bandeja'::text, i.id::text, coalesce(i.file_name, i.email_subject, 'Documento sin nombre'), nullif(concat_ws(' · ', i.email_from, i.created_by_name), ''), coalesce(i.email_received_at, i.created_at), null::numeric,
         case when coalesce(i.doc_kind, 'factura') not in ('factura', 'ticket') then 'No es una factura: ' || i.doc_kind || '.'
              else coalesce(i.reason, case i.status when 'falta_pdf' then 'Ha llegado un enlace y falta su PDF.' when 'sin_destino' then 'No se sabe de qué empresa es.' when 'leido' then 'Está leído y no ha salido ninguna factura.'
                                                    when 'recibido' then 'Ha llegado y no se ha leído.' when 'leyendo' then 'Se quedó a medio leer.' else 'No se ha podido leer.' end) end, 1, i.link_url
    from public.document_inbox i
   where i.account_id = p_cuenta and i.status in ('recibido', 'leyendo', 'leido', 'falta_pdf', 'sin_destino', 'error', 'no_es_factura') and coalesce(i.email_id, '') not like 'drive:%'
  union all
  -- El portal: lo subido que no llegó a la bandeja, y los mensajes con ficheros que nadie ha abierto.
  select s.party_id, null::uuid, 1, 'portal', case when s.estado = 'recibido' and s.created_at > now() - interval '1 hour' then 'curso' else 'falta' end, 'portal', s.id::text, s.nombre, null::text, s.created_at, null::numeric,
         coalesce(s.error, case s.estado when 'sin_buzon' then 'Lo subió el cliente y su cuenta no tiene dónde recibirlo.' else 'Lo subió el cliente y no ha llegado a Sumied.' end), 1, null::text
    from public.conta_portal_subida s where s.account_id = p_cuenta and s.estado in ('recibido', 'sin_buzon', 'error')
  union all
  select m.party_id, null::uuid, 1, 'portal', 'falta', 'portal', m.id::text, coalesce(a.x ->> 'nombre', 'Fichero de un mensaje'), m.autor_nombre, m.created_at, null::numeric, 'Viene en un mensaje del portal que nadie ha abierto.', 1, null::text
    from public.conta_portal_mensaje m cross join lateral jsonb_array_elements(m.adjuntos) a(x) where m.account_id = p_cuenta and m.de = 'cliente' and m.leido_at is null
  union all
  -- Una respuesta a «pedir la factura» que no se pudo leer.
  select null::uuid, r.company_id, 1, 'pedidas', case when r.estado = 'leyendo' and r.cambiado_at > now() - interval '1 hour' then 'curso' else 'falta' end, 'pedidas', r.mensaje_id::text, 'Respuesta de un cliente', null::text, r.cambiado_at,
         null::numeric, coalesce(nullif(r.texto, ''), 'No se ha podido leer la respuesta.'), 1, null::text
    from public.conta_banco_respuesta r where r.account_id = p_cuenta and r.estado <> 'hecho'
  union all
  -- El enlace de la Renta: papeles subidos que nadie del despacho ha mirado.
  select d.titular_party_id, null::uuid, 1, 'renta', 'falta', 'renta', d.id::text, p.nombre, 'Renta ' || d.ejercicio, p.subido_at, null::numeric, 'Lo ha subido el cliente y nadie lo ha mirado.', 1, null::text
    from public.conta_renta_papel p join public.conta_renta_declaracion d on d.id = p.declaracion_id
   where p.account_id = p_cuenta and p.subido_at is not null and p.quitado_at is null and p.visto_at is null
  union all
  -- Las notificaciones oficiales que no se sabe de quién son, y los envíos de MsNotifica sin notificación.
  select null::uuid, null::uuid, 1, 'notificaciones', 'falta', 'notificacion', c.id::text, c.asunto, concat_ws(' · ', c.organismo, c.notificado), c.puesta_at, null::numeric, 'No se sabe de qué cliente es.', 1, null::text
    from public.conta_cyn_notificacion c where c.account_id = p_cuenta and c.party_id is null and c.estado <> 'archivada'
  union all
  select e.party_id, null::uuid, 1, 'notificaciones', 'falta', 'notificacion', e.id::text, 'Envío de MsNotifica', null::text, e.recibida_at, null::numeric, 'Ha llegado y no se ha convertido en notificación.', 1, null::text
    from public.conta_msnotifica_entrada e where e.account_id = p_cuenta and e.notificacion_id is null
  union all
  -- Las nóminas que llegan por correo y no casan con nadie.
  select null::uuid, y.company_id, 1, 'nominas', 'falta', 'nomina', y.id::text, 'Nómina' || coalesce(' ' || lpad(y.period_month::text, 2, '0') || '/' || y.period_year, ''), y.read_name, y.created_at, y.total_cost,
         coalesce(y.reason, 'No se sabe de qué trabajador es.'), 1, null::text
    from public.payroll_inbox y where y.account_id = p_cuenta and y.status in ('unmatched', 'error');

  -- ── 2 · En Sumied, sin validar ────────────────────────────────────────────────────────────────────────────────────────
  return query
  select null::uuid, v.company_id, 2, case when i.id is not null then public._conta_recorrido_fuente(i.channel, i.email_id) when v.arrival_channel in ('correo', 'portal') then public._conta_recorrido_fuente(v.arrival_channel, null) else 'a_mano' end,
         'falta'::text, 'recibida'::text, v.id::text, concat_ws(', ', coalesce(s.name, v.issuer_name, 'Sin proveedor'), coalesce(v.invoice_number, 'sin número')), null::text, coalesce(v.invoice_date::timestamptz, v.created_at), v.grand_total,
         null::text, 1, null::text
    from public.supplier_invoice v
    left join public.supplier s on s.id = v.supplier_id
    left join public.document_inbox i on i.id = v.inbox_id
   where v.account_id = p_cuenta and v.company_id is not null and v.status in ('borrador', 'en_revision', 'con_discrepancias', 'aprobada') and v.discarded_at is null and v.journal_entry_id is null
     and coalesce(v.source, '') <> 'traida' and v.import_run_id is null
     and not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
     and not exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status = 'validado');

  -- ── 3 · Validado y no está en Cegid ───────────────────────────────────────────────────────────────────────────────────
  return query
  select null::uuid, g.company_id, 3, case when i.id is not null then public._conta_recorrido_fuente(i.channel, i.email_id) when v.arrival_channel in ('correo', 'portal') then public._conta_recorrido_fuente(v.arrival_channel, null) else 'a_mano' end,
         'falta'::text, case when v.id is null then 'asiento' else 'gasto' end, coalesce(v.id, g.doc_id)::text, concat_ws(', ', coalesce(s.name, v.issuer_name, 'Gasto'), coalesce(g.numero, 'sin número')), null::text, coalesce(v.invoice_date::timestamptz, g.desde_en), g.total, g.porque, 1, null::text
    from public._conta_erp10_gastos_sin_entrar() g
    left join public.journal_entry e on e.id = g.doc_id and e.account_id = p_cuenta
    left join lateral (select x.* from public.supplier_invoice x where x.account_id = p_cuenta and (x.id = g.doc_id or x.journal_entry_id = g.doc_id or (e.source_type = 'supplier_invoice' and x.id = e.source_id)) limit 1) v on true
    left join public.supplier s on s.id = v.supplier_id
    left join public.document_inbox i on i.id = v.inbox_id
   where g.account_id = p_cuenta
  union all
  select null::uuid, m.company_id, 3, 'sumied', 'falta', 'emitida', m.invoice_id::text, 'Factura emitida ' || coalesce(m.numero, 'sin número'), null::text, m.emitida_en, m.total, m.porque, 1, null::text
    from public._conta_erp10_emitidas_sin_entrar() m where m.account_id = p_cuenta;
end $$;

-- ── La regla ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Cada cliente activo, una fila. falta: 'empresa', 'carpeta', 'cegid'; vacío, la cumple. Con la subida a Cegid encendida y a falta de la primera comprobación, Cegid sí está. Su empresa puede estar en otra cuenta del despacho.
create or replace function public._conta_recorrido_obligados(p_cuenta uuid) returns table (party_id uuid, company_id uuid, nombre text, falta text[])
language sql stable security definer set search_path = public as $$
  with sin as materialized (select * from public._conta_recorrido_sin(p_cuenta))
  select p.id, e.id, p.name,
         array_remove(array[
           case when e.id is null then 'empresa' end,
           case when e.id is null or case when e.account_id = p_cuenta then exists (select 1 from sin s where s.company_id = e.id and s.paso = 1)
                                          else not exists (select 1 from public.conta_drive_carpeta k where k.company_id = e.id and k.activa and k.ultimo_fallo is null and k.ultima_pasada_at >= now() - interval '1 day') end then 'carpeta' end,
           case when e.id is null or case when e.account_id = p_cuenta then exists (select 1 from sin s where s.company_id = e.id and s.paso = 3 and s.motivo not like 'Falta la primera comprobación%')
                                          else not exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = e.id and z.encendida and not coalesce(z.es_pruebas, false)) end then 'cegid' end], null)
    from public.conta_crm_cliente_estado t
    join public.party p on p.id = t.party_id and p.account_id = p_cuenta and p.archived_at is null
    left join lateral (select c.id, c.account_id from public.conta_despacho_empresa d join public.company c on c.id = d.company_id and c.is_active
                        where d.account_id = p_cuenta and d.party_id = p.id order by c.account_id = p_cuenta desc, c.id limit 1) e on true
   where t.account_id = p_cuenta and t.estado = 'activo'
$$;

-- Los del resto que una persona ya ha mirado y no tienen que estar.
create table if not exists public.conta_recorrido_filtrado (
  account_id uuid not null references public.accounts(id) on delete cascade,
  clave text not null check (clave ~ '^[0-9a-f-]{36}$'),
  por text,
  en timestamptz not null default now(),
  primary key (account_id, clave)
);
comment on table public.conta_recorrido_filtrado is 'REC2 · Clientes o empresas fuera de la regla (activo con cuota) que una persona ha filtrado en «Qué falta por llegar». Si pasan a activos, vuelven a salir.';
alter table public.conta_recorrido_filtrado enable row level security;
revoke all on public.conta_recorrido_filtrado from public, anon, authenticated;
grant all on public.conta_recorrido_filtrado to service_role;

create or replace function public.conta_recorrido_filtrar(p_cuenta uuid, p_clave uuid, p_fuera boolean, p_quien text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501'; end if;
  if not exists (select 1 from public.company c where c.id = p_clave and c.account_id = p_cuenta) and not exists (select 1 from public.party p where p.id = p_clave and p.account_id = p_cuenta) then
    raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002'; end if;
  if not p_fuera then delete from public.conta_recorrido_filtrado where account_id = p_cuenta and clave = p_clave::text; return; end if;
  if exists (select 1 from public._conta_recorrido_obligados(p_cuenta) o where p_clave in (o.party_id, o.company_id)) then
    raise exception 'Es un cliente activo con cuota: no se puede filtrar.' using errcode = '22023'; end if;
  insert into public.conta_recorrido_filtrado (account_id, clave, por) values (p_cuenta, p_clave::text, left(p_quien, 200)) on conflict (account_id, clave) do nothing;
end $$;

create or replace function public.conta_recorrido_leer(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501'; end if;
  with obligados as materialized (select * from public._conta_recorrido_obligados(p_cuenta)
  ), vinculo as materialized (
    select d.party_id, d.company_id, c.account_id is distinct from p_cuenta as fuera from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id where d.account_id = p_cuenta and d.party_id is not null
  ), docs as materialized (
    select coalesce(x.company_id, w.company_id) as empresa, coalesce(x.party_id, (select y.party_id from vinculo y where y.company_id = x.company_id limit 1)) as cliente, x.paso, x.fuente, x.grupo, sum(x.n)::int as n
      from public._conta_recorrido_docs(p_cuenta) x left join vinculo w on w.party_id = x.party_id and not w.fuera group by 1, 2, 3, 4, 5
  ), filas as (
    -- Las empresas que llevan su contabilidad aquí.
    select c.id::text as clave, coalesce(c.trade_name, c.legal_name) as nombre, c.tax_id as nif, c.id as empresa, (select y.party_id from vinculo y where y.company_id = c.id limit 1) as cliente, 'aqui' as contabilidad
      from public.company c where c.account_id = p_cuenta and c.is_active
    union all
    -- Los clientes sin contabilidad aquí que mandan documentos: se guardan en su carpeta y de ahí no pasan.
    select p.id::text, p.name, p.tax_id, null::uuid, p.id, case when exists (select 1 from vinculo y where y.party_id = p.id and y.company_id is not null and y.fuera) then 'otra_cuenta' else 'ninguna' end
      from public.party p
     where p.account_id = p_cuenta and not exists (select 1 from vinculo y join public.company c on c.id = y.company_id and c.is_active where y.party_id = p.id and not y.fuera)
       and (exists (select 1 from obligados o where o.party_id = p.id) or exists (select 1 from docs d where d.cliente = p.id) or exists (select 1 from public.conta_drive_guardado g where g.account_id = p_cuenta and g.party_id = p.id))
    union all
    select 'sin', 'Sin cliente conocido', null, null::uuid, null::uuid, 'nadie' where exists (select 1 from docs d where d.empresa is null and d.cliente is null)
  ), sin as materialized (select * from public._conta_recorrido_sin(p_cuenta))
  select jsonb_build_object('leido_at', now(),
    'fuentes', coalesce((select jsonb_object_agg(f.fuente, f.motivo) from public._conta_recorrido_fuentes(p_cuenta) f), '{}'::jsonb),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('clave', f.clave, 'nombre', f.nombre, 'nif', f.nif, 'company_id', f.empresa, 'party_id', f.cliente, 'contabilidad', f.contabilidad,
        'falta', (select to_jsonb(o.falta) from obligados o where o.party_id = f.cliente limit 1),
        'filtrado', (select jsonb_build_object('por', x.por, 'en', x.en) from public.conta_recorrido_filtrado x where x.account_id = p_cuenta and x.clave = f.clave),
        'docs', coalesce((select jsonb_agg(jsonb_build_array(d.paso, d.fuente, d.grupo, d.n)) from docs d
                           where case when f.empresa is not null then d.empresa = f.empresa when f.cliente is not null then d.cliente = f.cliente and (d.empresa is null or not exists (select 1 from public.company c where c.id = d.empresa and c.account_id = p_cuenta and c.is_active))
                                      else d.empresa is null and d.cliente is null end), '[]'::jsonb),
        'sin', coalesce((select jsonb_object_agg(s.paso, s.motivo) from sin s where s.company_id = f.empresa), '{}'::jsonb)) order by f.nombre) from filas f), '[]'::jsonb),
    -- Lo que no cabe en ninguna fila (una empresa apagada, sin ficha): se dice, no se calla.
    'sueltos', coalesce((select sum(d.n)::int from docs d where d.empresa is not null and d.cliente is null and not exists (select 1 from public.company c where c.id = d.empresa and c.account_id = p_cuenta and c.is_active)), 0))
    into v;
  return v;
end $$;

-- El aviso de una cuenta: {asunto, texto}, o nulo si no hay nada que decir. Nombra a veinte de cada cosa y dice cuántos más hay.
create or replace function public._conta_recorrido_aviso(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_falta text; v_parado text; v_entradas text; n_falta int; n_parado int;
begin
  with f as (
    select o.nombre, o.falta, row_number() over (order by cardinality(o.falta) desc, o.nombre, o.party_id) as orden, count(*) over () as n
      from public._conta_recorrido_obligados(p_cuenta) o where cardinality(o.falta) > 0)
  select coalesce(max(f.n), 0), string_agg('· ' || f.nombre || ': ' || (select string_agg(case x when 'empresa' then 'empresa en Sumied' when 'carpeta' then 'carpeta en lectura' else 'Cegid' end, ', ') from unnest(f.falta) x), chr(10) order by f.orden)
                                   filter (where f.orden <= 40)
    into n_falta, v_falta from f;

  with vinculo as materialized (
    select d.party_id, d.company_id from public.conta_despacho_empresa d join public.company c on c.id = d.company_id and c.account_id = p_cuenta where d.account_id = p_cuenta and d.party_id is not null
  ), d as materialized (
    -- Desde cuándo está parado: en el paso 2, desde que entró en Sumied y no desde la fecha de la factura; en el 3, desde que debería estar en Cegid.
    select x.company_id, x.party_id, x.paso, x.n from public._conta_recorrido_docs(p_cuenta) x
      left join public.supplier_invoice i on x.tipo = 'recibida' and i.id::text = x.ref
     where x.grupo = 'falta' and x.paso < 3 and coalesce(case when x.paso = 2 then i.created_at else x.momento end, '-infinity') < now() - interval '24 hours'
    union all
    select e.company_id, null::uuid, 3, 1 from public._conta_erp10_gastos_sin_entrar() e where e.account_id = p_cuenta and coalesce(e.desde_en, '-infinity') < now() - interval '24 hours'
    union all
    select e.company_id, null::uuid, 3, 1 from public._conta_erp10_emitidas_sin_entrar() e where e.account_id = p_cuenta and coalesce(e.emitida_en, '-infinity') < now() - interval '24 hours'
  ), q as (
    select coalesce(d.company_id, w.company_id) as empresa, case when coalesce(d.company_id, w.company_id) is null then d.party_id end as cliente, sum(d.n) as n,
           coalesce(sum(d.n) filter (where d.paso = 1), 0) as p1, coalesce(sum(d.n) filter (where d.paso = 2), 0) as p2, coalesce(sum(d.n) filter (where d.paso = 3), 0) as p3
      from d left join lateral (select y.company_id from vinculo y where y.party_id = d.party_id limit 1) w on true group by 1, 2
  ), o as (
    select q.*, coalesce(c.trade_name, c.legal_name, p.name, 'Sin cliente conocido') as nombre,
           row_number() over (order by (q.empresa is null and q.cliente is null) desc, q.n desc, coalesce(c.trade_name, c.legal_name, p.name)) as orden
      from q left join public.company c on c.id = q.empresa left join public.party p on p.id = q.cliente
  )
  select count(*), string_agg('· ' || o.nombre || ': ' || concat_ws(', ', case when o.p1 > 0 then o.p1 || ' sin llegar a Sumied' end, case when o.p2 > 0 then o.p2 || ' sin validar' end,
                                                                          case when o.p3 > 0 then o.p3 || ' sin llegar a Cegid' end), chr(10) order by o.orden) filter (where o.orden <= 20)
    into n_parado, v_parado from o;

  -- Los buzones personales y los chats del equipo no se miran nunca: eso lo dice la pantalla, no un correo cada mañana.
  select string_agg('· ' || f.motivo, chr(10) order by f.fuente) into v_entradas from public._conta_recorrido_fuentes(p_cuenta) f where f.fuente in ('correo', 'whatsapp');

  if n_falta + n_parado = 0 and v_entradas is null then return null; end if;
  return jsonb_build_object(
    'asunto', case when n_falta = 1 then 'A 1 cliente activo le falta carpeta, Sumied o Cegid' when n_falta > 1 then 'A ' || n_falta || ' clientes activos les falta carpeta, Sumied o Cegid'
                   when n_parado = 1 then '1 cliente tiene documentos parados desde hace más de un día' when n_parado > 1 then n_parado || ' clientes tienen documentos parados desde hace más de un día'
                   else 'Hay entradas de documentos que no se están mirando' end,
    'texto', concat_ws(chr(10) || chr(10),
      'NO SE ESTÁ MIRANDO' || chr(10) || v_entradas,
      'CLIENTES ACTIVOS A LOS QUE LES FALTA ALGO (' || n_falta || ')' || chr(10) || v_falta || case when n_falta > 40 then chr(10) || 'y ' || (n_falta - 40) || ' más' else '' end,
      'CON ALGO PARADO DESDE HACE MÁS DE UN DÍA (' || n_parado || ')' || chr(10) || v_parado || case when n_parado > 20 then chr(10) || 'y ' || (n_parado - 20) || ' más' else '' end,
      'Están todos, uno a uno y con su porqué, en Clientes › Qué falta por llegar.'));
end $$;

-- Cada mañana, a cada despacho con su Drive puesto. Uno al día como mucho.
create or replace function public._conta_recorrido_avisar() returns integer
language plpgsql security definer set search_path = public as $$
declare c record; a jsonb; v_n int := 0;
begin
  for c in select x.account_id from public.conta_drive_conexion x join public.accounts y on y.id = x.account_id where y.tax_advisor_since is not null loop
    a := public._conta_recorrido_aviso(c.account_id);
    if a is not null and public.encolar_alerta(p_kind => 'conta_recorrido', p_subject => a ->> 'asunto', p_message => a ->> 'texto', p_debounce_kind => 'conta_recorrido:' || c.account_id,
                                               p_debounce_window => interval '20 hours', p_account_id => c.account_id) is not null then v_n := v_n + 1; end if;
  end loop;
  return v_n;
end $$;

revoke all on function public._conta_recorrido_docs(uuid), public._conta_recorrido_obligados(uuid), public._conta_recorrido_aviso(uuid), public._conta_recorrido_avisar() from public, anon, authenticated;
grant execute on function public._conta_recorrido_docs(uuid), public._conta_recorrido_obligados(uuid), public._conta_recorrido_aviso(uuid), public._conta_recorrido_avisar() to service_role;
revoke all on function public.conta_recorrido_leer(uuid), public.conta_recorrido_filtrar(uuid, uuid, boolean, text) from public, anon;
grant execute on function public.conta_recorrido_leer(uuid), public.conta_recorrido_filtrar(uuid, uuid, boolean, text) to authenticated, service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-recorrido-aviso') then perform cron.unschedule('conta-recorrido-aviso'); end if;
    perform cron.schedule('conta-recorrido-aviso', '45 6 * * *', $cron$select public._conta_recorrido_avisar()$cron$);
  end if;
end $$;
