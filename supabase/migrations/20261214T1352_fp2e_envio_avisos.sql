-- supabase/migrations/20261214T1352_fp2e_envio_avisos.sql
--
-- FP2e (14/12) · EL ENVÍO DE VERDAD DE LOS AVISOS DE IMPAGADO, por el Gmail conectado de cada empresa. Hasta hoy
-- «Reclamar ahora» decía en pantalla que Sumied aún no mandaba nada. Aquí, la puerta de la base y el registro de cada
-- envío; el correo lo manda conta-recobro-enviar (_shared/cobros/avisoCorreo.ts).
--
-- Reglas de Julio (14/12): NADA llega a ningún cliente sin su OK expreso. Un aviso a un cliente necesita «Reclamar solo»
-- encendido en la empresa (solo un administrador; hoy apagado en todas) y, en la función, la empresa en el secreto
-- RECOBRO_ENVIO_REAL. Las pruebas van SOLO al correo de quien pulsa y no cuentan en el calendario. La suspensión del
-- servicio sale solo cuando una persona la confirma, y entonces el recibo queda «Servicio suspendido».
--
--   1. AÑADE a conta_recobro_aviso la columna cuerpo (el texto que salió; admite nulos).
--   2. AÑADE conta_recobro_suspension (la suspensión confirmada y enviada de cada recibo, una como mucho) y
--      conta_recobro_prueba (las pruebas, que nunca van al cliente). Nuevas y vacías.
--   3. AÑADE conta_recobro_envio_empezar (con el JWT de quien pulsa): la puerta y el apunte «enviando».
--   4. AÑADE conta_recobro_envio_resultado (solo el servicio): el resultado y el historial del recibo.
--   5. AÑADE conta_recobro_suspensiones(empresa): los recibos con el servicio suspendido, para la pantalla.
--   6. AÑADE _conta_recobro_correo_de(cliente, empresa) y conta_recobro_correos(empresa): el correo del aviso. El de la ficha
--      y, si la ficha no tiene, el de GoCardless (conta_gc_cliente) o el de Bitrix24 (conta_crm_registro, la copia), de
--      esa empresa o de su cuenta (regla 9). Julio, 14/12: «si alguno no tiene email hay que buscarlo en Bitrix o
--      GoCardless». No escribe en la ficha: lo dice la pantalla («el de GoCardless»).
--   7. AÑADE conta_recobro_envios(empresa): lo enviado (avisos, suspensiones y pruebas), a quién, cuándo y cómo acabó.
--
-- Solo añade: no cambia ni rellena nada de lo que existe, no manda nada a nadie ni toca el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261214T1352_fp2e_envio_avisos.down.sql

-- 1 · El texto que salió ------------------------------------------------------------------------------------------------------
alter table public.conta_recobro_aviso add column if not exists cuerpo text;
comment on column public.conta_recobro_aviso.cuerpo is 'FP2e · El texto del aviso tal como salió (con los huecos rellenos).';

-- 2 · Las tablas nuevas -------------------------------------------------------------------------------------------------------
create table if not exists public.conta_recobro_suspension (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  company_id     uuid not null references public.company(id) on delete cascade,
  recibo_id      uuid not null references public.conta_recibo_control(id) on delete cascade,
  para           text not null,
  estado         text not null default 'enviando' check (estado in ('enviando', 'enviado', 'fallo')),
  a_mano         boolean not null default false,
  quien_id       uuid,
  quien_nombre   text,
  creado_at      timestamptz not null default now(),
  resuelto_at    timestamptz,
  proveedor      text not null default 'gmail' check (proveedor = 'gmail'),
  proveedor_id   text unique,
  motivo         text,
  remitente      text,
  asunto         text,
  cuerpo         text,
  importe_cent   integer check (importe_cent is null or importe_cent > 0)
);
create unique index if not exists conta_recobro_suspension_una on public.conta_recobro_suspension (recibo_id) where estado in ('enviando', 'enviado');
create index if not exists conta_recobro_suspension_empresa on public.conta_recobro_suspension (company_id, creado_at desc);
comment on table public.conta_recobro_suspension is
  'FP2e · La suspensión del servicio por impago de cada recibo: sale solo cuando una persona la confirma. Con estado «enviado», el recibo tiene el servicio suspendido. Solo la escriben conta_recobro_envio_*.';
alter table public.conta_recobro_suspension enable row level security;
drop policy if exists conta_recobro_suspension_leer on public.conta_recobro_suspension;
create policy conta_recobro_suspension_leer on public.conta_recobro_suspension for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_suspension from anon, authenticated;
grant select on public.conta_recobro_suspension to authenticated;
grant all on public.conta_recobro_suspension to service_role;

create table if not exists public.conta_recobro_prueba (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  company_id     uuid not null references public.company(id) on delete cascade,
  recibo_id      uuid not null references public.conta_recibo_control(id) on delete cascade,
  tipo           text not null check (tipo in ('aviso', 'suspension')),
  n              integer not null check (n between 1 and 5),
  para           text not null,
  para_cliente   text,
  estado         text not null default 'enviando' check (estado in ('enviando', 'enviado', 'fallo')),
  quien_id       uuid,
  quien_nombre   text,
  creado_at      timestamptz not null default now(),
  resuelto_at    timestamptz,
  proveedor_id   text,
  motivo         text,
  remitente      text,
  asunto         text,
  cuerpo         text
);
create index if not exists conta_recobro_prueba_empresa on public.conta_recobro_prueba (company_id, creado_at desc);
comment on table public.conta_recobro_prueba is
  'FP2e · Las pruebas del aviso de impagado: van SOLO al correo de quien pulsa (nunca al cliente) y no cuentan en el calendario. Solo la escriben conta_recobro_envio_*.';
alter table public.conta_recobro_prueba enable row level security;
drop policy if exists conta_recobro_prueba_leer on public.conta_recobro_prueba;
create policy conta_recobro_prueba_leer on public.conta_recobro_prueba for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_prueba from anon, authenticated;
grant select on public.conta_recobro_prueba to authenticated;
grant all on public.conta_recobro_prueba to service_role;

-- 6 · El correo del aviso (antes de la puerta, que lo usa) ------------------------------------------------------------------
create or replace function public._conta_recobro_correo_de(p_party uuid, p_company uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('correo', c, 'de', 'ficha') from (select public._conta_recobro_correo(f.email) c from public.customer_fiscal f where f.party_id = p_party) x where c is not null limit 1),
    (select jsonb_build_object('correo', c, 'de', 'gocardless') from (select public._conta_recobro_correo(g.correo) c, g.leido_at from public.conta_gc_cliente g
       where g.party_id = p_party and g.company_id = p_company) x where c is not null order by leido_at desc nulls last limit 1),
    (select jsonb_build_object('correo', c, 'de', 'bitrix') from (select public._conta_recobro_correo(r.correo) c, r.actualizado_at from public.conta_crm_registro r
       join public.company co on co.id = p_company and co.account_id = r.account_id
       where r.party_id = p_party and r.archivado_at is null) x where c is not null order by actualizado_at desc nulls last limit 1),
    jsonb_build_object('correo', null, 'de', null)) $$;
revoke all on function public._conta_recobro_correo_de(uuid, uuid) from public, anon, authenticated;

create or replace function public.conta_recobro_correos(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  -- Solo los clientes con recibos de la empresa cuya ficha no tiene correo: de dónde sale el suyo (o que no hay).
  return coalesce((select jsonb_agg(jsonb_build_object('party_id', x.party_id) || public._conta_recobro_correo_de(x.party_id, p_company))
    from (select distinct r.party_id from public.conta_recibo_control r left join public.customer_fiscal f on f.party_id = r.party_id
           where r.company_id = p_company and public._conta_recobro_correo(f.email) is null) x), '[]'::jsonb);
end $$;
revoke all on function public.conta_recobro_correos(uuid) from public, anon;
grant execute on function public.conta_recobro_correos(uuid) to authenticated;

-- 3 · La puerta ----------------------------------------------------------------------------------------------------------------
create or replace function public.conta_recobro_envio_empezar(p_recibo uuid, p_tipo text, p_prueba boolean, p_a_mano boolean,
                                                              p_importe_cent integer, p_referencia text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.conta_recibo_control; a public.conta_recobro_ajuste; g public.conta_envio_gmail;
  v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
  v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_de int; v_hechos int; v_n int; v_tope int; v_para text; v_cliente_correo text; v_id uuid; v_tabla text;
  v_parada text; v_cliente text; v_emp text; v_iban text; v_bancos int; v_ref text := nullif(btrim(coalesce(p_referencia, '')), '');
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then
    raise exception 'Solo un administrador o un encargado manda avisos de impagado.' using errcode = '42501';
  end if;
  if p_tipo is null or p_tipo not in ('aviso', 'suspension') then raise exception 'Se manda un «aviso» o la «suspension».' using errcode = '22023'; end if;
  if r.estado in ('pagado', 'incobrable', 'anulado') then raise exception 'Ese recibo ya no se reclama (%).', r.estado using errcode = '23514'; end if;
  select parada into v_parada from public.conta_recobro_parada where recibo_id = p_recibo;
  if v_parada = 'dice_que_ha_pagado' then raise exception 'El cliente dice que ha pagado: se espera a ver el dinero en el banco.' using errcode = '23514'; end if;
  if v_parada = 'pausado' then raise exception 'Los avisos de este recibo están en pausa.' using errcode = '23514'; end if;
  v_tope := coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0) + coalesce(r.recargo_cent, 0);
  if p_importe_cent is null or p_importe_cent <= 0 or p_importe_cent > v_tope then
    raise exception 'El importe del aviso (%) no cuadra con lo que debe el recibo (hasta %).', p_importe_cent, v_tope using errcode = '22023';
  end if;
  if v_ref is not null and v_ref !~ '^REC [0-9]{4}-[0-9]{2}/[0-9]{4}$' then raise exception 'La referencia del pago no tiene la forma «REC AAAA-MM/NNNN».' using errcode = '22023'; end if;

  -- Por dónde sale: el Gmail de la empresa, conectado y con la dirección comprobada.
  select * into g from public.conta_envio_gmail where company_id = r.company_id;
  if g.estado is distinct from 'conectada' then
    raise exception 'El Gmail de la empresa no está conectado%: no ha salido nada. Se conecta en Ajustes › Ejercicio.',
      case when g.estado = 'reconectar' then ' (Google pide volver a conectar)' else '' end using errcode = '23514';
  end if;
  if g.desde is null or g.desde_comprobado_at is null then
    raise exception 'Falta comprobar desde qué dirección sale el correo de la empresa: no ha salido nada. Se hace en Ajustes › Ejercicio.' using errcode = '23514';
  end if;

  -- El calendario: qué aviso toca, nunca dos el mismo día y la suspensión solo tras todos los avisos.
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  v_de := coalesce(a.avisos, 3);
  select count(*) into v_hechos from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado';
  if exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes')
     or exists (select 1 from public.conta_recobro_suspension where recibo_id = p_recibo and estado = 'enviando' and creado_at > now() - interval '10 minutes') then
    raise exception 'Ya se está enviando un aviso de este recibo: espera un momento.' using errcode = '23505';
  end if;
  if p_tipo = 'aviso' then
    if v_hechos >= v_de then raise exception 'Ya salieron los % avisos de este recibo: lo siguiente es la suspensión o lo decidís vosotros.', v_de using errcode = '23514'; end if;
    v_n := v_hechos + 1;
    if not coalesce(p_prueba, false) and exists (select 1 from public.conta_recobro_aviso where recibo_id = p_recibo and estado = 'enviado'
                                                  and (creado_at at time zone 'Europe/Madrid')::date = v_hoy) then
      raise exception 'Hoy ya salió un aviso de este recibo: nunca salen dos el mismo día.' using errcode = '23514';
    end if;
  else
    if a.suspension_dia is null then raise exception 'Esta empresa no tiene día de suspensión: se pone en Ajustes › Pagos y TPV › Los avisos de impagado.' using errcode = '23514'; end if;
    if v_hechos < v_de then raise exception 'Aún no han salido los % avisos (van %): la suspensión va después.', v_de, v_hechos using errcode = '23514'; end if;
    if exists (select 1 from public.conta_recobro_suspension where recibo_id = p_recibo and estado = 'enviado') then
      raise exception 'Este recibo ya tiene el servicio suspendido.' using errcode = '23505';
    end if;
    v_n := v_de;
  end if;

  v_cliente_correo := public._conta_recobro_correo_de(r.party_id, r.company_id)->>'correo';
  if coalesce(p_prueba, false) then
    -- La prueba: al correo de quien pulsa, nunca al cliente. Sirve con «Reclamar solo» apagado.
    select public._conta_recobro_correo(u.email) into v_para from auth.users u where u.id = auth.uid();
    if v_para is null then raise exception 'Tu usuario no tiene un correo válido: la prueba no tiene a dónde ir.' using errcode = '23514'; end if;
    insert into public.conta_recobro_prueba (account_id, company_id, recibo_id, tipo, n, para, para_cliente, quien_id, quien_nombre)
    values (r.account_id, r.company_id, r.id, p_tipo, v_n, v_para, v_cliente_correo, auth.uid(), v_quien) returning id into v_id;
    v_tabla := 'prueba';
  else
    if not coalesce(a.reclamar_solo, false) then
      raise exception '«Reclamar solo» está apagado en esta empresa: no sale ningún aviso a clientes, tampoco confirmándolo. Lo enciende Julio. Puedes mandarte una prueba.' using errcode = '23514';
    end if;
    if v_cliente_correo is null then raise exception 'El cliente no tiene correo ni en su ficha, ni en GoCardless ni en Bitrix24: ponlo en su ficha y vuelve a intentarlo.' using errcode = '23514'; end if;
    v_para := v_cliente_correo;
    if p_tipo = 'aviso' then
      insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, a_mano, quien_id, quien_nombre, forma_pago, devuelto_cent, recargo_cent)
      values (r.account_id, r.company_id, r.id, v_n, v_de, v_para, coalesce(p_a_mano, false), auth.uid(), v_quien, null,
              nullif(coalesce(r.devuelto_cent, 0) + coalesce(r.arrastrado_cent, 0), 0), coalesce(r.recargo_cent, 0))
      returning id into v_id;
      v_tabla := 'aviso';
    else
      insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para, a_mano, quien_id, quien_nombre, importe_cent)
      values (r.account_id, r.company_id, r.id, v_para, coalesce(p_a_mano, false), auth.uid(), v_quien, p_importe_cent) returning id into v_id;
      v_tabla := 'suspension';
    end if;
  end if;

  select coalesce(nullif(btrim(f.legal_name), ''), nullif(btrim(p.name), ''), '') into v_cliente
    from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = r.party_id;
  select coalesce(nullif(btrim(trade_name), ''), legal_name) into v_emp from public.company where id = r.company_id;
  -- La cuenta para la transferencia: la misma regla que conta_impagados (la de banco activa; la predeterminada si hay varias).
  select count(*) into v_bancos from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null;
  select iban into v_iban from public.treasury_account where company_id = r.company_id and kind = 'bank' and is_active and iban is not null
    and (v_bancos = 1 or is_default) order by is_default desc limit 1;
  return jsonb_build_object('envio', v_id, 'tabla', v_tabla, 'tipo', p_tipo, 'prueba', coalesce(p_prueba, false), 'para', v_para, 'para_cliente', v_cliente_correo,
    'recibo', r.id, 'n', v_n, 'de', v_de, 'cliente', v_cliente, 'empresa', coalesce(v_emp, ''), 'mes', r.mes, 'importe_cent', p_importe_cent,
    'referencia', v_ref, 'iban', v_iban, 'suspension_dia', a.suspension_dia, 'textos', a.textos,
    'gmail_desde', g.desde, 'gmail_nombre', g.nombre_remitente, 'account_id', r.account_id, 'company_id', r.company_id);
end $$;
revoke all on function public.conta_recobro_envio_empezar(uuid, text, boolean, boolean, integer, text, text) from public, anon;
grant execute on function public.conta_recobro_envio_empezar(uuid, text, boolean, boolean, integer, text, text) to authenticated;

-- 4 · El resultado (solo el servicio) -------------------------------------------------------------------------------------------
create or replace function public.conta_recobro_envio_resultado(p_tabla text, p_envio uuid, p_ok boolean, p_proveedor_id text, p_motivo text,
                                                                p_remitente text, p_asunto text, p_cuerpo text, p_enlace_token text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_recibo uuid; v_cuenta uuid; v_empresa uuid; v_para text; v_quien text; v_n int; v_de int; v_estado text; v_enlace uuid;
  v_motivo text := case when p_ok then null else coalesce(nullif(btrim(left(p_motivo, 500)), ''), 'sin motivo') end;
begin
  if p_tabla = 'aviso' then
    if p_enlace_token is not null then select id into v_enlace from public.conta_enlace_pago where token = p_enlace_token; end if;
    update public.conta_recobro_aviso set estado = case when p_ok then 'enviado' else 'fallo' end, proveedor_id = nullif(p_proveedor_id, ''),
           motivo = v_motivo, remitente = p_remitente, asunto = left(p_asunto, 300), cuerpo = left(p_cuerpo, 8000), enlace_id = coalesce(v_enlace, enlace_id),
           forma_pago = case when v_enlace is not null then 'enlace' else 'transferencia' end, falta_tpv = v_enlace is null, resuelto_at = now()
     where id = p_envio and estado = 'enviando' returning recibo_id, account_id, company_id, para, quien_nombre, n, de into v_recibo, v_cuenta, v_empresa, v_para, v_quien, v_n, v_de;
  elsif p_tabla = 'suspension' then
    update public.conta_recobro_suspension set estado = case when p_ok then 'enviado' else 'fallo' end, proveedor_id = nullif(p_proveedor_id, ''),
           motivo = v_motivo, remitente = p_remitente, asunto = left(p_asunto, 300), cuerpo = left(p_cuerpo, 8000), resuelto_at = now()
     where id = p_envio and estado = 'enviando' returning recibo_id, account_id, company_id, para, quien_nombre into v_recibo, v_cuenta, v_empresa, v_para, v_quien;
  elsif p_tabla = 'prueba' then
    update public.conta_recobro_prueba set estado = case when p_ok then 'enviado' else 'fallo' end, proveedor_id = nullif(p_proveedor_id, ''),
           motivo = v_motivo, remitente = p_remitente, asunto = left(p_asunto, 300), cuerpo = left(p_cuerpo, 8000), resuelto_at = now()
     where id = p_envio and estado = 'enviando' returning recibo_id into v_recibo;
    if v_recibo is null then raise exception 'Esa prueba no está en marcha.' using errcode = 'P0002'; end if;
    return; -- Las pruebas no van al historial del recibo: no le ha llegado nada al cliente.
  else
    raise exception 'Tabla de envío desconocida: %', p_tabla using errcode = '22023';
  end if;
  if v_recibo is null then raise exception 'Ese envío no está en marcha.' using errcode = 'P0002'; end if;
  select estado into v_estado from public.conta_recibo_control where id = v_recibo;
  insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
  values (v_cuenta, v_empresa, v_recibo, v_estado, v_estado,
          case when p_tabla = 'aviso' and p_ok then format('Aviso %s de %s enviado a %s desde %s.', v_n, v_de, v_para, coalesce(p_remitente, 'el Gmail de la empresa'))
               when p_tabla = 'aviso' then format('El aviso %s de %s no ha salido a %s: %s', v_n, v_de, v_para, v_motivo)
               when p_ok then format('Servicio suspendido por impago: aviso de suspensión enviado a %s desde %s.', v_para, coalesce(p_remitente, 'el Gmail de la empresa'))
               else format('El aviso de suspensión no ha salido a %s: %s El servicio no queda suspendido.', v_para, v_motivo) end,
          coalesce(v_quien, 'Sumied'));
end $$;
revoke all on function public.conta_recobro_envio_resultado(text, uuid, boolean, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.conta_recobro_envio_resultado(text, uuid, boolean, text, text, text, text, text, text) to service_role;

-- 5 · Los recibos con el servicio suspendido ----------------------------------------------------------------------------------
create or replace function public.conta_recobro_suspensiones(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('recibo_id', s.recibo_id, 'el', (s.resuelto_at at time zone 'Europe/Madrid')::date, 'quien', s.quien_nombre) order by s.resuelto_at)
                     from public.conta_recobro_suspension s where s.company_id = p_company and s.estado = 'enviado'), '[]'::jsonb);
end $$;
revoke all on function public.conta_recobro_suspensiones(uuid) from public, anon;
grant execute on function public.conta_recobro_suspensiones(uuid) to authenticated;

-- 7 · Lo enviado -----------------------------------------------------------------------------------------------------------------
create or replace function public.conta_recobro_envios(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  return coalesce((select jsonb_agg(e order by e->>'at' desc) from (select u.e from (
    select jsonb_build_object('que', format('Aviso %s de %s', a.n, a.de), 'prueba', false, 'recibo_id', a.recibo_id, 'mes', r.mes, 'cliente', p.name, 'para', a.para,
             'estado', a.estado, 'motivo', a.motivo, 'asunto', a.asunto, 'quien', a.quien_nombre, 'at', coalesce(a.resuelto_at, a.creado_at)) e
      from public.conta_recobro_aviso a join public.conta_recibo_control r on r.id = a.recibo_id left join public.party p on p.id = r.party_id where a.company_id = p_company
    union all
    select jsonb_build_object('que', 'Suspensión del servicio', 'prueba', false, 'recibo_id', s.recibo_id, 'mes', r.mes, 'cliente', p.name, 'para', s.para,
             'estado', s.estado, 'motivo', s.motivo, 'asunto', s.asunto, 'quien', s.quien_nombre, 'at', coalesce(s.resuelto_at, s.creado_at))
      from public.conta_recobro_suspension s join public.conta_recibo_control r on r.id = s.recibo_id left join public.party p on p.id = r.party_id where s.company_id = p_company
    union all
    select jsonb_build_object('que', case when t.tipo = 'suspension' then 'Prueba de la suspensión' else format('Prueba del aviso %s', t.n) end, 'prueba', true,
             'recibo_id', t.recibo_id, 'mes', r.mes, 'cliente', p.name, 'para', t.para, 'estado', t.estado, 'motivo', t.motivo, 'asunto', t.asunto, 'quien', t.quien_nombre,
             'at', coalesce(t.resuelto_at, t.creado_at))
      from public.conta_recobro_prueba t join public.conta_recibo_control r on r.id = t.recibo_id left join public.party p on p.id = r.party_id where t.company_id = p_company
    ) u(e) order by u.e->>'at' desc limit 300) z), '[]'::jsonb);
end $$;
revoke all on function public.conta_recobro_envios(uuid) from public, anon;
grant execute on function public.conta_recobro_envios(uuid) to authenticated;
