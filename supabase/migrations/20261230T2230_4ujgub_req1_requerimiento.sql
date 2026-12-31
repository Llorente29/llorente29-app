-- supabase/migrations/20261230T2230_4ujgub_req1_requerimiento.sql
--
-- REQ1 · De la carta a la contestación (Julio, 30/12: «que crees todos los procesos… hazlo de tirón»): Sumied lee el documento entero de cada
-- notificación, reúne lo que hay en los libros del cliente y escribe un BORRADOR de contestación para que lo revise una persona.
--
--   1. conta_cyn_lectura: lo que dice el documento (qué impuesto y periodo, qué pide, qué facturas nombra, qué importes, a quién embarga). De todas.
--   2. conta_cyn_respuesta: el borrador, lo que falta por reunir y si una persona lo ha tocado. Solo de las que se contestan.
--   3. conta_cyn_expediente: lo que Sumied tiene de esos periodos, calculado al mirarlo: el 303 presentado, el libro de I.V.A. y sus facturas, con
--      su documento o sin él, y cuáles de las que pide están. Solo lo ve quien puede ver los impuestos de esa empresa.
--   4. conta_cyn_lectura_toca y las dos de guardar: lo que usa la función conta-cyn-respuesta (solo el servidor), que despierta el cron cada 10 min.
--      Trabaja sola en los despachos que recogen contacto@ (COR1); en los demás, cuando una persona lo pide.
--
-- NO SE ENVÍA NI SE PRESENTA NADA: el borrador se queda en Sumied. No avisa a nadie, no crea tareas y no toca ningún libro: solo los lee.
-- Solo añade. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261230T2230_4ujgub_req1_requerimiento.down.sql

create table if not exists public.conta_cyn_lectura (
  notificacion_id  uuid primary key references public.conta_cyn_notificacion(id) on delete cascade,
  account_id       uuid not null references public.accounts(id) on delete cascade,
  estado           text not null default 'pendiente' check (estado in ('pendiente', 'lista', 'error')),
  datos            jsonb,
  fallo            text check (fallo is null or length(fallo) <= 300),
  intentos         integer not null default 0,
  tomada_at        timestamptz,
  hecha_at         timestamptz,
  creado_at        timestamptz not null default now()
);
comment on table public.conta_cyn_lectura is
  'REQ1 · Lo que dice el documento de una notificación, leído con IA y sin comprobar: {modelo, impuesto, ejercicio, periodos, pide, facturas, importes, motivos, embargo, recurso, donde, resumen}.';
create table if not exists public.conta_cyn_respuesta (
  notificacion_id  uuid primary key references public.conta_cyn_notificacion(id) on delete cascade,
  account_id       uuid not null references public.accounts(id) on delete cascade,
  estado           text not null default 'pendiente' check (estado in ('pendiente', 'lista', 'error')),
  borrador         text check (borrador is null or length(borrador) <= 40000),
  faltan           jsonb not null default '[]'::jsonb,
  fallo            text check (fallo is null or length(fallo) <= 300),
  intentos         integer not null default 0,
  tomada_at        timestamptz,
  hecha_at         timestamptz,
  pedida_por       uuid,
  editado_at       timestamptz,
  editado_por      uuid,
  creado_at        timestamptz not null default now()
);
comment on table public.conta_cyn_respuesta is 'REQ1 · El borrador de contestación de una notificación. Nunca se envía ni se presenta desde Sumied.';
alter table public.conta_cyn_lectura enable row level security;
alter table public.conta_cyn_respuesta enable row level security;
revoke all on public.conta_cyn_lectura, public.conta_cyn_respuesta from anon, authenticated;
grant all on public.conta_cyn_lectura, public.conta_cyn_respuesta to service_role;

-- La empresa del cliente que lleva este despacho en Sumied: por su NIF, en la cuenta del despacho o en la suya propia.
create or replace function public._conta_cyn_empresa(p_cuenta uuid, p_party uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select c.id
    from public.party p
    left join public.conta_gestoria_cliente g on g.party_id = p.id and g.account_id = p.account_id
    join public.company c on public.conta_nif_normal(c.tax_id) = public.conta_nif_normal(p.tax_id) and c.account_id in (p.account_id, g.cuenta_propia_account_id)
   where p.id = p_party and p.account_id = p_cuenta and public.conta_nif_normal(p.tax_id) is not null
   order by c.is_active desc, (select count(*) from public.tax_return r where r.company_id = c.id) desc, c.created_at
   limit 1
$$;

-- Lo que hay de esos periodos. Los importes, los del libro tal como los suma el 303 (conta_impuesto_303_apuntes).
create or replace function public.conta_cyn_expediente(p_notificacion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  n public.conta_cyn_notificacion; v_datos jsonb; v_empresa public.company; v_anio int; v_periodos text[]; v_per text; v_out jsonb := '[]'; v_facturas jsonb := '[]'; v_f jsonb; v_d jsonb; v_pedidas jsonb;
begin
  select * into n from public.conta_cyn_notificacion where id = p_notificacion;
  if n.id is null or (auth.uid() is not null and not coalesce(n.account_id = any (public.current_user_account_ids()::uuid[]), false)) then
    raise exception 'No existe esa notificación o no es de tu despacho.' using errcode = 'P0002';
  end if;
  select l.datos into v_datos from public.conta_cyn_lectura l where l.notificacion_id = n.id and l.estado = 'lista';
  select * into v_empresa from public.company where id = public._conta_cyn_empresa(n.account_id, n.party_id);
  if v_empresa.id is null then return jsonb_build_object('empresa', null); end if;
  if auth.uid() is not null and not coalesce(public.conta_impuesto_puede_gestionar(v_empresa.id), false) then return jsonb_build_object('empresa', null, 'sin_permiso', true); end if;
  v_anio := case when v_datos ->> 'ejercicio' ~ '^20\d\d$' then (v_datos ->> 'ejercicio')::int end;
  if v_anio is not null then
    select array_agg(distinct p order by p) into v_periodos from jsonb_array_elements_text(case when jsonb_typeof(v_datos -> 'periodos') = 'array' then v_datos -> 'periodos' else '[]' end) p where p ~ '^([1-4]T|0[1-9]|1[0-2])$';
    v_periodos := coalesce(v_periodos, array['1T', '2T', '3T', '4T']);
    foreach v_per in array v_periodos loop
      select jsonb_build_object('estado', r.status, 'presentado_at', r.filed_at, 'csv', r.aeat_csv, 'resultado', r.result_kind, 'importe', r.amount,
               'casillas', coalesce((select jsonb_object_agg(b.box, b.value) from public.tax_return_box b where b.tax_return_id = r.id and coalesce(b.value, 0) <> 0), '{}'))
        into v_d from public.tax_return r where r.company_id = v_empresa.id and r.form_code = '303' and r.fiscal_year = v_anio and r.period = v_per order by (r.filed_at is not null) desc, r.sequence desc limit 1;
      select coalesce(jsonb_agg(jsonb_build_object('periodo', v_per, 'libro', case when a.book = 'issued' then 'emitida' else 'recibida' end, 'numero', concat_ws('', a.series, a.number),
               'fecha', a.issue_date, 'nombre', a.counterpart_name, 'nif', a.counterpart_tax_id, 'base', a.tax_base, 'tipo', a.tax_rate, 'cuota', a.tax_amount, 'deducible', a.deductible_amount,
               'origen', a.source_type, 'origen_id', a.source_id,
               'documento', case a.source_type when 'supplier_invoice' then exists (select 1 from public.supplier_invoice s where s.id = a.source_id and s.raw_document_url is not null)
                                               when 'customer_invoice' then exists (select 1 from public.customer_invoice s where s.id = a.source_id and s.pdf_path is not null) else false end)
               order by a.book, a.issue_date, a.number), '[]')
        into v_f from public.conta_impuesto_303_apuntes(v_empresa.id, v_anio, v_per) a;
      v_out := v_out || jsonb_build_object('periodo', v_per, 'declaracion', v_d, 'libro', (select jsonb_build_object(
          'emitidas', count(*) filter (where x ->> 'libro' = 'emitida'), 'repercutido', coalesce(sum((x ->> 'cuota')::numeric) filter (where x ->> 'libro' = 'emitida'), 0),
          'recibidas', count(*) filter (where x ->> 'libro' = 'recibida'), 'soportado', coalesce(sum((x ->> 'cuota')::numeric) filter (where x ->> 'libro' = 'recibida'), 0),
          'deducible', coalesce(sum((x ->> 'deducible')::numeric) filter (where x ->> 'libro' = 'recibida'), 0),
          'sin_documento', count(*) filter (where x ->> 'libro' = 'recibida' and not (x ->> 'documento')::boolean)) from jsonb_array_elements(v_f) x));
      v_facturas := v_facturas || v_f; v_d := null;
    end loop;
  end if;
  -- Las que nombra la carta: está si coinciden número y NIF (o solo el número, si la carta no da el NIF). Sin mirar mayúsculas, guiones ni espacios.
  select coalesce(jsonb_agg(p.x || jsonb_build_object('esta', f.x is not null, 'documento', coalesce((f.x ->> 'documento')::boolean, false), 'cuota_libro', f.x -> 'cuota') order by p.i), '[]') into v_pedidas
    from jsonb_array_elements(case when jsonb_typeof(v_datos -> 'facturas') = 'array' then v_datos -> 'facturas' else '[]' end) with ordinality p(x, i)
    left join lateral (select y x from jsonb_array_elements(v_facturas) y
                        where public.conta_nif_normal(y ->> 'numero') = public.conta_nif_normal(p.x ->> 'numero')
                          and (public.conta_nif_normal(p.x ->> 'nif') is null or public.conta_nif_normal(y ->> 'nif') = public.conta_nif_normal(p.x ->> 'nif'))
                        order by (y ->> 'documento')::boolean desc limit 1) f on true;
  return jsonb_build_object('empresa', jsonb_build_object('id', v_empresa.id, 'account_id', v_empresa.account_id, 'nombre', v_empresa.legal_name, 'nif', v_empresa.tax_id),
    'ejercicio', v_anio, 'periodos', v_out, 'facturas', v_facturas, 'pedidas', v_pedidas);
end $$;

-- ── Lo que usa conta-cyn-respuesta ───────────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_cyn_respuesta_despertar() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-cyn-respuesta.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-cyn-respuesta',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
  return true;
end $$;

-- Pone en la cola lo que toca sin que nadie lo pida: leer las pendientes con documento de los despachos que recogen contacto@, y preparar la
-- contestación de las que se contestan. Devuelve si hay algo que hacer.
create or replace function public.conta_cyn_respuesta_encolar() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  insert into public.conta_cyn_lectura (notificacion_id, account_id)
  select n.id, n.account_id from public.conta_cyn_notificacion n
   where n.estado in ('sin_abrir', 'abierta') and exists (select 1 from public.conta_cyn_correo c where c.account_id = n.account_id and c.activa)
     and exists (select 1 from public.conta_crm_archivo a where a.objeto = 'notificacion' and a.objeto_id = n.id and a.borrado_at is null and (a.tipo_mime = 'application/pdf' or a.nombre ~* '\.pdf$'))
  on conflict do nothing;
  insert into public.conta_cyn_respuesta (notificacion_id, account_id)
  select n.id, n.account_id from public.conta_cyn_notificacion n join public.conta_cyn_lectura l on l.notificacion_id = n.id and l.estado = 'lista'
   where n.estado in ('sin_abrir', 'abierta') and n.party_id is not null and n.tipo in ('requerimiento', 'propuesta_liquidacion', 'inicio_comprobacion', 'sancion')
     and exists (select 1 from public.conta_cyn_correo c where c.account_id = n.account_id and c.activa)
  on conflict do nothing;
  return exists (select 1 from public.conta_cyn_lectura where estado = 'pendiente') or exists (select 1 from public.conta_cyn_respuesta where estado = 'pendiente');
end $$;

create or replace function public.conta_cyn_respuesta_repasar() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.conta_cyn_respuesta_encolar() then return false; end if;
  return public.conta_cyn_respuesta_despertar();
end $$;

-- Coge el siguiente trabajo y lo reserva 5 minutos. A los tres intentos se queda en «error». Primero lo que ha pedido una persona.
create or replace function public.conta_cyn_respuesta_toca() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_que text; n public.conta_cyn_notificacion;
begin
  perform public.conta_cyn_respuesta_encolar();
  update public.conta_cyn_lectura set estado = 'error', fallo = coalesce(fallo, 'No se ha podido leer el documento.') where estado = 'pendiente' and intentos >= 3 and tomada_at < now() - interval '5 minutes';
  update public.conta_cyn_respuesta set estado = 'error', fallo = coalesce(fallo, 'No se ha podido escribir el borrador.') where estado = 'pendiente' and intentos >= 3 and tomada_at < now() - interval '5 minutes';
  select r.notificacion_id into v_id from public.conta_cyn_respuesta r join public.conta_cyn_lectura l on l.notificacion_id = r.notificacion_id and l.estado = 'lista'
   where r.estado = 'pendiente' and r.intentos < 3 and (r.tomada_at is null or r.tomada_at < now() - interval '5 minutes')
   order by r.pedida_por is null, r.creado_at limit 1 for update of r skip locked;
  if v_id is not null then
    v_que := 'escribir'; update public.conta_cyn_respuesta set tomada_at = now(), intentos = intentos + 1 where notificacion_id = v_id;
  else
    select l.notificacion_id into v_id from public.conta_cyn_lectura l left join public.conta_cyn_respuesta r on r.notificacion_id = l.notificacion_id
     where l.estado = 'pendiente' and l.intentos < 3 and (l.tomada_at is null or l.tomada_at < now() - interval '5 minutes')
     order by r.pedida_por is null, l.creado_at limit 1 for update of l skip locked;
    if v_id is null then return null; end if;
    v_que := 'leer'; update public.conta_cyn_lectura set tomada_at = now(), intentos = intentos + 1 where notificacion_id = v_id;
  end if;
  select * into n from public.conta_cyn_notificacion where id = v_id;
  return jsonb_build_object('que', v_que, 'notificacion_id', n.id, 'cuenta', n.account_id, 'organismo', n.organismo, 'tipo', n.tipo, 'asunto', n.asunto, 'referencia', n.referencia,
    'cliente', (select name from public.party where id = n.party_id), 'nif', (select tax_id from public.party where id = n.party_id), 'plazo_hasta', n.plazo_hasta,
    'lectura', (select datos from public.conta_cyn_lectura where notificacion_id = n.id),
    'expediente', case when v_que = 'escribir' then public.conta_cyn_expediente(n.id) end,
    'documentos', (select coalesce(jsonb_agg(jsonb_build_object('ruta', a.ruta, 'bytes', a.bytes) order by a.creado_at), '[]') from public.conta_crm_archivo a
                    where a.objeto = 'notificacion' and a.objeto_id = n.id and a.borrado_at is null and (a.tipo_mime = 'application/pdf' or a.nombre ~* '\.pdf$')));
end $$;

-- p_soltar: no ha sido culpa de este documento (la IA caída): no se le gasta el intento.
create or replace function public.conta_cyn_lectura_guardar(p_notificacion uuid, p_datos jsonb, p_fallo text default null, p_soltar boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Solo el servidor guarda una lectura.' using errcode = '42501'; end if;
  update public.conta_cyn_lectura set
    estado = case when p_datos is not null then 'lista' when not p_soltar and intentos >= 3 then 'error' else 'pendiente' end,
    datos = coalesce(p_datos, datos), fallo = left(p_fallo, 300), hecha_at = case when p_datos is not null then now() end,
    intentos = case when p_soltar then greatest(intentos - 1, 0) else intentos end, tomada_at = case when p_datos is null then null else tomada_at end
   where notificacion_id = p_notificacion;
end $$;

create or replace function public.conta_cyn_respuesta_guardar(p_notificacion uuid, p_borrador text, p_faltan jsonb, p_fallo text default null, p_soltar boolean default false) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Solo el servidor guarda un borrador.' using errcode = '42501'; end if;
  -- Lo que ha tocado una persona mientras tanto no se pisa.
  update public.conta_cyn_respuesta set
    estado = case when p_borrador is not null then 'lista' when not p_soltar and intentos >= 3 then 'error' else 'pendiente' end,
    borrador = coalesce(left(p_borrador, 40000), borrador), faltan = coalesce(p_faltan, faltan), fallo = left(p_fallo, 300), hecha_at = case when p_borrador is not null then now() end,
    intentos = case when p_soltar then greatest(intentos - 1, 0) else intentos end, tomada_at = case when p_borrador is null then null else tomada_at end
   where notificacion_id = p_notificacion and estado = 'pendiente';
end $$;

-- ── La pantalla ──────────────────────────────────────────────────────────────────────────────────────────────────────

create or replace function public.conta_cyn_respuesta_ver(p_notificacion uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_exp jsonb; l public.conta_cyn_lectura; r public.conta_cyn_respuesta;
begin
  -- Comprueba que es de su despacho.
  v_exp := public.conta_cyn_expediente(p_notificacion);
  select * into l from public.conta_cyn_lectura where notificacion_id = p_notificacion;
  select * into r from public.conta_cyn_respuesta where notificacion_id = p_notificacion;
  return jsonb_build_object(
    'lectura', case when l.notificacion_id is not null then jsonb_build_object('estado', l.estado, 'datos', l.datos, 'fallo', l.fallo, 'hecha_at', l.hecha_at) end,
    -- El borrador lleva cifras de los libros: con el mismo permiso que ellos.
    'respuesta', case when r.notificacion_id is not null and not coalesce((v_exp ->> 'sin_permiso')::boolean, false) then
        jsonb_build_object('estado', r.estado, 'borrador', r.borrador, 'faltan', r.faltan, 'fallo', r.fallo, 'hecha_at', r.hecha_at, 'editado_at', r.editado_at,
                           'editado_por', case when r.editado_por is not null then public._conta_crm_persona_nombre(r.account_id, r.editado_por) end) end,
    'expediente', v_exp);
end $$;

create or replace function public._conta_cyn_respuesta_puede(p_notificacion uuid) returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_cuenta uuid;
begin
  if auth.uid() is null then raise exception 'Esto lo hace una persona.' using errcode = '42501'; end if;
  v := public.conta_cyn_expediente(p_notificacion);
  if coalesce((v ->> 'sin_permiso')::boolean, false) then raise exception 'La contestación la prepara quien lleva los impuestos de este cliente.' using errcode = '42501'; end if;
  select account_id into v_cuenta from public.conta_cyn_notificacion where id = p_notificacion;
  return v_cuenta;
end $$;

-- Pedir que lea y escriba, o que lo haga otra vez. Si alguien ya lo ha cambiado, solo con p_rehacer.
create or replace function public.conta_cyn_respuesta_pedir(p_notificacion uuid, p_rehacer boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := public._conta_cyn_respuesta_puede(p_notificacion);
begin
  if not exists (select 1 from public.conta_crm_archivo a where a.objeto = 'notificacion' and a.objeto_id = p_notificacion and a.borrado_at is null and (a.tipo_mime = 'application/pdf' or a.nombre ~* '\.pdf$')) then
    raise exception 'Cuelga primero el PDF de la notificación.' using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_cyn_respuesta where notificacion_id = p_notificacion and editado_at is not null) and not p_rehacer then
    raise exception 'Este borrador ya lo ha cambiado una persona: hacerlo otra vez lo borraría.' using errcode = '22023';
  end if;
  insert into public.conta_cyn_lectura as l (notificacion_id, account_id) values (p_notificacion, v_cuenta)
  on conflict (notificacion_id) do update set estado = 'pendiente', intentos = 0, tomada_at = null, fallo = null where p_rehacer or l.estado = 'error';
  insert into public.conta_cyn_respuesta (notificacion_id, account_id, pedida_por) values (p_notificacion, v_cuenta, auth.uid())
  on conflict (notificacion_id) do update set estado = 'pendiente', intentos = 0, tomada_at = null, fallo = null, borrador = null, faltan = '[]', editado_at = null, editado_por = null, pedida_por = auth.uid();
  -- Si no se puede despertar ahora, lo coge el cron.
  begin perform public.conta_cyn_respuesta_despertar(); exception when others then raise log 'REQ1 · %', sqlerrm; end;
  return 'Leyendo el documento y preparando el borrador. Tarda uno o dos minutos y no se envía a nadie.';
end $$;

create or replace function public.conta_cyn_respuesta_escribir(p_notificacion uuid, p_texto text) returns text
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := public._conta_cyn_respuesta_puede(p_notificacion);
begin
  if nullif(btrim(p_texto), '') is null then raise exception 'El borrador está vacío.' using errcode = '22023'; end if;
  if length(p_texto) > 40000 then raise exception 'El borrador es demasiado largo.' using errcode = '22023'; end if;
  insert into public.conta_cyn_respuesta (notificacion_id, account_id, estado, borrador, hecha_at, editado_at, editado_por) values (p_notificacion, v_cuenta, 'lista', p_texto, now(), now(), auth.uid())
  on conflict (notificacion_id) do update set estado = 'lista', borrador = excluded.borrador, fallo = null, editado_at = now(), editado_por = auth.uid();
  return 'Borrador guardado en Sumied. No se ha enviado ni presentado.';
end $$;

revoke all on function public.conta_cyn_expediente(uuid), public.conta_cyn_respuesta_ver(uuid), public.conta_cyn_respuesta_pedir(uuid, boolean), public.conta_cyn_respuesta_escribir(uuid, text) from public, anon;
grant execute on function public.conta_cyn_expediente(uuid), public.conta_cyn_respuesta_ver(uuid), public.conta_cyn_respuesta_pedir(uuid, boolean), public.conta_cyn_respuesta_escribir(uuid, text) to authenticated, service_role;
revoke all on function public._conta_cyn_empresa(uuid, uuid), public._conta_cyn_respuesta_puede(uuid), public.conta_cyn_respuesta_despertar(), public.conta_cyn_respuesta_encolar(), public.conta_cyn_respuesta_repasar(),
  public.conta_cyn_respuesta_toca(), public.conta_cyn_lectura_guardar(uuid, jsonb, text, boolean), public.conta_cyn_respuesta_guardar(uuid, text, jsonb, text, boolean) from public, anon, authenticated;
grant execute on function public._conta_cyn_empresa(uuid, uuid), public.conta_cyn_respuesta_despertar(), public.conta_cyn_respuesta_encolar(), public.conta_cyn_respuesta_repasar(),
  public.conta_cyn_respuesta_toca(), public.conta_cyn_lectura_guardar(uuid, jsonb, text, boolean), public.conta_cyn_respuesta_guardar(uuid, text, jsonb, text, boolean) to service_role;

do $$ begin
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-cyn-respuesta') then perform cron.unschedule('conta-cyn-respuesta'); end if;
      perform cron.schedule('conta-cyn-respuesta', '8-59/10 * * * *', $cron$select public.conta_cyn_respuesta_repasar()$cron$);
    else raise notice 'REQ1: falta cron_secret en el Vault. No se crea el cron.';
    end if;
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
