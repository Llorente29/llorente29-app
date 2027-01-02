-- supabase/vuelta-atras/20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera.down.sql
-- REC2 · quita el reloj, la tabla y las funciones nuevas, y deja _conta_recorrido_docs y conta_recorrido_leer como en REC1. Se pierde solo a quién se había filtrado.
set local lock_timeout = '5s';
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-recorrido-aviso') then perform cron.unschedule('conta-recorrido-aviso'); end if;
  end if;
end $$;
drop function if exists public._conta_recorrido_avisar();
drop function if exists public._conta_recorrido_aviso(uuid);
drop function if exists public.conta_recorrido_filtrar(uuid, uuid, boolean, text);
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
drop function if exists public._conta_recorrido_obligados(uuid);
drop table if exists public.conta_recorrido_filtrado;
