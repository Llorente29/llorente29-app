-- supabase/migrations/20270102T1100_3lkfl1_rec1_recorrido.sql
--
-- REC1 · QUÉ FALTA POR LLEGAR (Julio, 02/01/2027: «qué hay en drive o mail que no se haya subido a sumied y qué hay en sumied que no se haya subido a cegid»,
-- «tiene que recoger cualquier fuente que se use para recibir documentos»). Una sola lista con todo lo que se ha quedado a mitad de camino, en tres pasos:
--   1. Recibido y no está en Sumied: correo, WhatsApp, carpetas de Drive, correo de facturas, portal, subido a mano, respuestas, Renta, notificaciones y nóminas.
--   2. En Sumied, sin validar: las recibidas que esperan (la misma regla que _conta_factura_espera, más los borradores y las que tienen discrepancias).
--   3. Validado y no está en Cegid: _conta_erp10_gastos_sin_entrar y _conta_erp10_emitidas_sin_entrar, las de los avisos de cada día.
-- Lo que Sumied no puede saber se dice («no se comprueba») con su porqué; nunca sale como cero.
--   · _conta_recorrido_docs: cada documento. grupo: falta · curso (se está haciendo) · guardado (en la carpeta de quien no lleva la contabilidad) · aparte (apartado a propósito: se enseña, no cuenta como que falta).
--   · _conta_recorrido_sin: qué no se comprueba de cada empresa. _conta_recorrido_fuentes: qué no se comprueba de cada entrada.
--   · conta_recorrido_leer (los recuentos) y conta_recorrido_cliente (los documentos de uno): las dos, solo administrador o encargado. Los recuentos salen de la
--     misma lista que se abre: no pueden decir otra cosa.
-- Solo AÑADE seis funciones que SOLO LEEN. Ni tablas, ni filas, ni relojes. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1100_3lkfl1_rec1_recorrido.down.sql

set local lock_timeout = '5s';

-- Por dónde entró una fila de la bandeja (document_inbox). Lo de Drive y las respuestas entran con canal «correo» y su marca en email_id.
create or replace function public._conta_recorrido_fuente(p_canal text, p_email_id text) returns text
language sql immutable set search_path = public as $$
  select case when p_email_id like 'drive:%' then 'drive' when p_email_id like 'pedida:%' then 'pedidas' when p_canal = 'correo' then 'facturas'
              when p_canal = 'portal' then 'portal' else 'a_mano' end
$$;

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

-- Lo que no se puede comprobar de cada empresa, con su porqué. Las facturas que Sumied tiene validadas y no se pueden comparar, contadas.
create or replace function public._conta_recorrido_sin(p_cuenta uuid) returns table (company_id uuid, paso integer, motivo text)
language sql stable security definer set search_path = public as $$
  with empresas as materialized (
    select c.id, z.company_id as con_salida, z.encendida, z.desde, coalesce(z.es_pruebas, false) as pruebas, a.drive, coalesce(m.modo, 'plan_general') = 'libro_ingresos' as libro
      from public.company c
      left join public.conta_erp10_salida_empresa z on z.company_id = c.id and z.account_id = c.account_id
      left join public.conta_cliente_a_punto a on a.company_id = c.id
      left join public.conta_erp10_libro_ingresos m on m.company_id = c.id and m.account_id = c.account_id
     where c.account_id = p_cuenta and c.is_active
  ), carpetas as materialized (
    select k.company_id, count(*) filter (where k.activa) as activas, count(*) filter (where k.activa and k.ultimo_fallo is not null) as fallan,
           count(*) filter (where k.activa and k.ultima_pasada_at is null) as sin_mirar, min(k.ultima_pasada_at) filter (where k.activa) as mas_vieja
      from public.conta_drive_carpeta k where k.account_id = p_cuenta group by 1
  )
  select e.id, 1, case when k.company_id is null then case e.drive when 'dudosa' then 'Hay varias carpetas de Drive que pueden ser la suya. Mientras no se elija una, Sumied no lee ninguna.'
                                                                   when 'por_buscar' then 'Aún no se ha buscado su carpeta de Drive, así que no se lee.'
                                                                   when 'sin_carpeta' then 'No se ha encontrado su carpeta de Drive, así que no se lee lo que haya en ella.'
                                                                   else 'No tiene puesta su carpeta de Drive, así que no se lee.' end
                       when k.activas = 0 then 'La lectura de su carpeta de Drive está apagada.'
                       when k.fallan > 0 then 'La última vez no se pudo leer su carpeta de Drive.'
                       when k.sin_mirar > 0 then 'Su carpeta de Drive todavía no se ha leído ninguna vez.'
                       else 'Su carpeta de Drive lleva sin leerse desde el ' || to_char(k.mas_vieja at time zone 'Europe/Madrid', 'DD/MM/YYYY') || '.' end
    from empresas e left join carpetas k on k.company_id = e.id
   where k.company_id is null or k.activas = 0 or k.fallan > 0 or k.sin_mirar > 0 or k.mas_vieja < now() - interval '1 day'
  union all
  select q.id, 3, q.porque || case when q.validadas > 0 then ' En Sumied hay ' || q.validadas || case when q.validadas = 1 then ' factura recibida validada que no se puede comparar.' else ' facturas recibidas validadas que no se pueden comparar.' end else '' end
    from (
      select e.id, case when e.con_salida is null then 'Esta empresa no tiene puesta la subida a Cegid.'
                        when e.pruebas then 'Es una empresa de pruebas de Cegid.'
                        when not e.encendida then 'La subida a Cegid está apagada en esta empresa.'
                        when not public.cuenta_puede_salir(p_cuenta) then 'Esta cuenta no sube nada a Cegid.'
                        when not exists (select 1 from public.account_connector ac join public.connector k on k.id = ac.connector_id where k.code = 'erp10' and ac.account_id = p_cuenta and ac.scope = 'company'
                                            and ac.company_id = e.id and ac.status = 'connected' and coalesce(btrim(ac.external_account_id), '') <> '') then 'Su conexión con Cegid no está puesta o ha dejado de valer.'
                        when not e.libro and not exists (select 1 from public.conta_erp10_igualado g where g.company_id = e.id and g.account_id = p_cuenta
                                            and g.igualado_en > (select min(x.creado_en) from public.conta_erp10_envio x where x.company_id = e.id and x.account_id = p_cuenta and x.estado = 'en_erp10'))
                             then 'Falta la primera comprobación con Cegid: hasta entonces no se sabe si sus gastos están allí.' end as porque,
             (select count(*) from public.supplier_invoice v where v.account_id = p_cuenta and v.company_id = e.id and v.discarded_at is null and coalesce(v.source, '') <> 'traida' and v.import_run_id is null
                 and (v.journal_entry_id is not null or exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id))) as validadas
        from empresas e) q
   where q.porque is not null
$$;

-- Lo que no se puede comprobar de una entrada entera. La que no sale aquí, se comprueba.
create or replace function public._conta_recorrido_fuentes(p_cuenta uuid) returns table (fuente text, motivo text)
language plpgsql stable security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.conta_drive_conexion x where x.account_id = p_cuenta;
  if not found or not c.activa or c.estado <> 'conectada' then
    return query select 'correo'::text, 'El guardado en Drive está apagado o sin conectar: no se mira el correo.'::text;
  elsif c.control_mirado_at is null or c.control_mirado_at < now() - interval '6 hours' then
    return query select 'correo'::text, 'El correo no se ha cuadrado ' || coalesce('desde el ' || to_char(c.control_mirado_at at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI'), 'ninguna vez') || '.';
  elsif c.control_entero_at is null then
    return query select 'correo'::text, 'Aún se está mirando lo anterior, desde el ' || to_char(coalesce(c.control_desde, c.guardar_desde) at time zone 'Europe/Madrid', 'DD/MM/YYYY') || '. Lo de los últimos días sí está.';
  end if;
  -- WhatsApp llega por la copia de Bitrix24: si está apagada, parada o sin permiso, puede faltar algo (la misma regla que su aviso de cada mañana).
  if public._conta_drive_whatsapp_desde(p_cuenta) is null then
    return query select 'whatsapp'::text, 'El guardado en Drive está apagado o sin conectar: no se mira WhatsApp.'::text;
  elsif not exists (select 1 from public.conta_crm_bitrix_copia b where b.account_id = p_cuenta and b.encendida) then
    return query select 'whatsapp'::text, 'La copia de Bitrix24, por donde llega WhatsApp, está apagada.'::text;
  elsif exists (select 1 from public.conta_crm_bitrix_copia b where b.account_id = p_cuenta
                   and (b.ultima_pasada_at is null or b.ultima_pasada_at < now() - interval '6 hours' or b.ultimo_error is not null or b.ultima_pasada ->> 'avisos' like '%conversaciones de WhatsApp%')) then
    return query select 'whatsapp'::text, 'La última copia de Bitrix24 no ha podido leer las conversaciones de WhatsApp: puede faltar algo.'::text;
  end if;
  if exists (select 1 from public.conta_crm_canal_buzon b where b.account_id = p_cuenta and b.compartido is not true) then
    return query select 'personales'::text, 'Solo se miran los buzones compartidos del despacho. Lo que un cliente mande al correo de una persona no se ve aquí.'::text;
  end if;
  if exists (select 1 from public.conta_bitrix_chat_archivo b where b.account_id = p_cuenta) then
    return query select 'bitrix'::text, 'Sumied copia los chats de Bitrix, pero no comprueba si cada fichero ha acabado en la carpeta de su cliente.'::text;
  end if;
end $$;

-- ── Lo que lee la pantalla ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_recorrido_leer(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501'; end if;
  with vinculo as materialized (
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
       and (exists (select 1 from docs d where d.cliente = p.id) or exists (select 1 from public.conta_drive_guardado g where g.account_id = p_cuenta and g.party_id = p.id))
    union all
    select 'sin', 'Sin cliente conocido', null, null::uuid, null::uuid, 'nadie' where exists (select 1 from docs d where d.empresa is null and d.cliente is null)
  ), sin as materialized (select * from public._conta_recorrido_sin(p_cuenta))
  select jsonb_build_object('leido_at', now(),
    'fuentes', coalesce((select jsonb_object_agg(f.fuente, f.motivo) from public._conta_recorrido_fuentes(p_cuenta) f), '{}'::jsonb),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('clave', f.clave, 'nombre', f.nombre, 'nif', f.nif, 'company_id', f.empresa, 'party_id', f.cliente, 'contabilidad', f.contabilidad,
        'docs', coalesce((select jsonb_agg(jsonb_build_array(d.paso, d.fuente, d.grupo, d.n)) from docs d
                           where case when f.empresa is not null then d.empresa = f.empresa when f.cliente is not null then d.cliente = f.cliente and (d.empresa is null or not exists (select 1 from public.company c where c.id = d.empresa and c.account_id = p_cuenta and c.is_active))
                                      else d.empresa is null and d.cliente is null end), '[]'::jsonb),
        'sin', coalesce((select jsonb_object_agg(s.paso, s.motivo) from sin s where s.company_id = f.empresa), '{}'::jsonb)) order by f.nombre) from filas f), '[]'::jsonb),
    -- Lo que no cabe en ninguna fila (una empresa apagada, sin ficha): se dice, no se calla.
    'sueltos', coalesce((select sum(d.n)::int from docs d where d.empresa is not null and d.cliente is null and not exists (select 1 from public.company c where c.id = d.empresa and c.account_id = p_cuenta and c.is_active)), 0))
    into v;
  return v;
end $$;

create or replace function public.conta_recorrido_cliente(p_cuenta uuid, p_clave text, p_cuantos integer default 300) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_id uuid := case when p_clave = 'sin' then null else p_clave::uuid end; v_empresa uuid;
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501'; end if;
  select c.id into v_empresa from public.company c where c.id = v_id and c.account_id = p_cuenta;
  with vinculo as materialized (
    select d.party_id, d.company_id, c.account_id is distinct from p_cuenta as fuera
      from public.conta_despacho_empresa d left join public.company c on c.id = d.company_id where d.account_id = p_cuenta and d.party_id is not null
  ), docs as materialized (
    select x.*, coalesce(x.company_id, w.company_id) as empresa, coalesce(x.party_id, (select y.party_id from vinculo y where y.company_id = x.company_id limit 1)) as cliente
      from public._conta_recorrido_docs(p_cuenta) x left join vinculo w on w.party_id = x.party_id and not w.fuera
  ), suyos as materialized (
    select d.*, row_number() over (partition by d.paso, d.grupo order by d.momento desc nulls last, d.ref) as orden, count(*) over (partition by d.paso, d.grupo) as total from docs d
     where case when p_clave = 'sin' then d.empresa is null and d.cliente is null when v_empresa is not null then d.empresa = v_empresa
                else d.cliente = v_id and (d.empresa is null or not exists (select 1 from public.company c where c.id = d.empresa and c.account_id = p_cuenta and c.is_active)) end
  )
  select jsonb_build_object('docs', coalesce(jsonb_agg(jsonb_build_object('paso', s.paso, 'fuente', s.fuente, 'grupo', s.grupo, 'tipo', s.tipo, 'ref', s.ref, 'nombre', s.nombre, 'detalle', s.detalle, 'momento', s.momento,
           'importe', s.importe, 'n', s.n, 'enlace', s.enlace, 'total', s.total,
           -- Lo que le falta a una factura sin validar: lo mismo que dice su ficha.
           'motivo', case when s.tipo = 'recibida' then coalesce((select string_agg(m.motivo, ' ' order by m.orden) from public.conta_recibida_motivos(s.ref::uuid) m),
                                                                 public._conta_factura_espera(s.ref::uuid) ->> 'motivo', 'Espera a que alguien la valide.') else s.motivo end)
         order by s.paso, s.grupo desc, s.orden), '[]'::jsonb)) into v
    from suyos s where s.orden <= greatest(1, least(coalesce(p_cuantos, 300), 1000));
  return v;
end $$;

revoke all on function public._conta_recorrido_fuente(text, text), public._conta_recorrido_docs(uuid), public._conta_recorrido_sin(uuid), public._conta_recorrido_fuentes(uuid) from public, anon, authenticated;
grant execute on function public._conta_recorrido_fuente(text, text), public._conta_recorrido_docs(uuid), public._conta_recorrido_sin(uuid), public._conta_recorrido_fuentes(uuid) to service_role;
revoke all on function public.conta_recorrido_leer(uuid), public.conta_recorrido_cliente(uuid, text, integer) from public, anon;
grant execute on function public.conta_recorrido_leer(uuid), public.conta_recorrido_cliente(uuid, text, integer) to authenticated, service_role;
comment on function public.conta_recorrido_leer(uuid) is 'REC1 · Qué documentos se han quedado a mitad de camino, por cliente, paso y entrada, y qué no se comprueba. Solo lee.';
comment on function public.conta_recorrido_cliente(uuid, text, integer) is 'REC1 · Los documentos de un cliente que se han quedado a mitad de camino, uno a uno, con su porqué. Solo lee.';
