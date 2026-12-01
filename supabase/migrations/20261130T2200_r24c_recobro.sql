-- supabase/migrations/20261130T2200_r24c_recobro.sql
--
-- R24 · paso 3 · El recobro de los recibos devueltos: los ajustes, la lista de cada día, «Reclamar» y lo que guarda cada
-- aviso. Va detrás de la 0733 (R24 · paso 1, conta_recibo_control) y usa el calendario puro del paso 2
-- (supabase/functions/_shared/cobros/recobro.ts).
--
-- Reglas de Julio (26/11 y 30/11), y cómo las guarda la base:
--   · Sin reintentos de GoCardless. Un aviso con enlace de pago cada 3 días, como mucho 3 (días 0, 3 y 6); el día 9 «Lo
--     decide QBO». Los días y el número de avisos, en Ajustes › Cobros (conta_recobro_ajuste).
--   · El recargo 0018 (1,65 € + IVA = 2,00 €) va DENTRO del enlace: el enlace cobra lo devuelto más 2,00 €.
--   · Siempre una confirmación antes de lanzar: la base no manda nada; solo apunta el aviso que una persona confirma
--     (conta_recobro_aviso_empezar, con la sesión de quien pulsa) y su resultado (solo el servidor).
--   · «Reclamar solo», por empresa: APAGADO al nacer, y solo lo cambia un administrador. Apagado, no sale nada, tampoco
--     confirmándolo: la puerta de la base dice que no y no apunta nada.
--   · Sin el TPV de la empresa (conta_cobro_redsys listo para el enlace) no hay enlace: la puerta lo dice en palabras
--     («Falta el TPV de <empresa> en Ajustes › Cobros») y no deja enviar.
--   · Nada pasa a pagado sin ver el dinero: el aviso del banco (Redsys) solo deja el enlace en «el banco dice que ha
--     pagado»; el recibo pasa a pagado cuando el abono del TPV está en el banco (conta_banco_cobro_tarjeta con su
--     movimiento, y la referencia «WEB…» leída del concepto de ese movimiento), con conta_recobro_casar.
--   · La deuda real (regla de Julio): lo que el cliente ya ha pagado por otra vía (transferencia, traspaso o tarjeta, ya
--     casados en el recibo del mes) no es deuda. La lista lo resta de lo devuelto; si lo cubre, el recibo sale «Pagado
--     por otra vía», no cuenta en «Te deben» y no se le reclama (_conta_recobro_otra_via_cent).
--   · El correo sale por el mismo camino que las facturas (#889): el Gmail de la empresa, desde la misma dirección
--     comprobada (conta_envio_gmail). Sin él conectado y comprobado, la puerta lo dice y no sale nada
--     (_conta_recobro_falta_gmail). No hay otro proveedor.
--   · Bitrix24: no se escribe nada.
--
--   1 · La referencia «WEB<comercio> <ddmm>» del abono del TPV NO se copia a ningún sitio: se lee del concepto del
--       movimiento del banco cada vez (_conta_recobro_referencia). Un solo dato, y la tanda no toca ninguna tabla que exista.
--   2 · conta_recobro_ajuste, conta_recobro_enlace (+ _intento), conta_recobro_aviso y conta_recobro_parada (NUEVAS,
--       vacías).
--   3 · Las funciones (NUEVAS): leer, ajustes, interruptor, parar, incobrable, la puerta del aviso y su resultado, el
--       enlace (ver, datos, pedido), el aviso del banco y casar.
--
-- Solo añade (tablas y funciones nuevas): no cambia ni rellena nada de lo que existe.
--
-- No toca conta_recibo, GoCardless, el cobro de facturas (conta_enlace_pago), Bitrix24 ni nada del camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2200_r24c_recobro.down.sql

-- 1 · La referencia «WEB…» de los pagos con tarjeta -------------------------------------------------------------------------
-- Del concepto del movimiento del abono del TPV en el banco: «WEB<comercio> <ddmm>» (null si no es un abono del TPV).
create or replace function public._conta_recobro_referencia(p_concepto text) returns text language sql immutable as $$
  select case when upper(coalesce(p_concepto, '')) ~ '^WEB[0-9]{6,}' then substring(upper(p_concepto) from '^(WEB[0-9]{6,}(?:\s+[0-9]{4})?)') end $$;
revoke all on function public._conta_recobro_referencia(text) from public, anon;

-- 2 · Las tablas --------------------------------------------------------------------------------------------------------------
create table if not exists public.conta_recobro_ajuste (
  company_id          uuid primary key references public.company(id) on delete cascade,
  account_id          uuid not null references public.accounts(id) on delete cascade,
  cada_dias           integer not null default 3 check (cada_dias between 1 and 15),
  avisos              integer not null default 3 check (avisos between 1 and 5),
  reclamar_solo       boolean not null default false,
  reclamar_solo_at    timestamptz,
  reclamar_solo_por   text,
  asunto              text check (asunto is null or length(asunto) <= 200),
  cuerpo              text check (cuerpo is null or length(cuerpo) <= 4000),
  cambiado_at         timestamptz not null default now(),
  cambiado_por        text
);
comment on table public.conta_recobro_ajuste is
  'R24c · El recobro de cada empresa: cada cuántos días y cuántos avisos (de serie 3 y 3), «Reclamar solo» (apagado al nacer; solo un administrador) y el texto del aviso. Solo lo escriben las funciones conta_recobro_*.';
alter table public.conta_recobro_ajuste enable row level security;
drop policy if exists conta_recobro_ajuste_leer on public.conta_recobro_ajuste;
create policy conta_recobro_ajuste_leer on public.conta_recobro_ajuste for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_ajuste from anon, authenticated;
grant select on public.conta_recobro_ajuste to authenticated;
grant all on public.conta_recobro_ajuste to service_role;

create table if not exists public.conta_recobro_enlace (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.accounts(id) on delete cascade,
  company_id        uuid not null references public.company(id) on delete cascade,
  recibo_id         uuid not null references public.conta_recibo_control(id) on delete cascade,
  token             text not null unique check (token ~ '^[0-9a-f]{64}$'),
  devuelto_cent     integer not null check (devuelto_cent > 0),
  recargo_cent      integer not null default 200 check (recargo_cent >= 0),
  total_cent        integer not null check (total_cent = devuelto_cent + recargo_cent),
  estado            text not null default 'abierto' check (estado in ('abierto', 'banco_dice_pagado', 'pagado', 'anulado')),
  pedido            text,
  banco_dice_at     timestamptz,
  banco_dice_cent   integer,
  pagado_at         timestamptz,
  pagado_mov        uuid,
  pagado_tarjeta    timestamptz,
  pagado_ref        text,
  creado_at         timestamptz not null default now()
);
create unique index if not exists conta_recobro_enlace_vivo on public.conta_recobro_enlace (recibo_id) where estado in ('abierto', 'banco_dice_pagado');
comment on table public.conta_recobro_enlace is
  'R24c · El enlace de pago de un recibo devuelto: lo devuelto más el recargo 0018 (2,00 €). «banco_dice_pagado» = el aviso del TPV; «pagado» solo con el abono en el banco (conta_recobro_casar).';
alter table public.conta_recobro_enlace enable row level security;
drop policy if exists conta_recobro_enlace_leer on public.conta_recobro_enlace;
create policy conta_recobro_enlace_leer on public.conta_recobro_enlace for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_enlace from anon, authenticated;
grant select on public.conta_recobro_enlace to authenticated;
grant all on public.conta_recobro_enlace to service_role;

create table if not exists public.conta_recobro_enlace_intento (
  pedido      text primary key check (pedido ~ '^[0-9]{12}$'),
  enlace_id   uuid not null references public.conta_recobro_enlace(id) on delete cascade,
  importe_cent integer not null,
  created_at  timestamptz not null default now()
);
comment on table public.conta_recobro_enlace_intento is 'R24c · Cada «Pagar» con el TPV de un enlace de recobro: su número de pedido (no se repite, tampoco con los de las facturas).';
alter table public.conta_recobro_enlace_intento enable row level security;
revoke all on public.conta_recobro_enlace_intento from anon, authenticated;
grant all on public.conta_recobro_enlace_intento to service_role;

create table if not exists public.conta_recobro_aviso (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  company_id     uuid not null references public.company(id) on delete cascade,
  recibo_id      uuid not null references public.conta_recibo_control(id) on delete cascade,
  n              integer not null check (n between 1 and 5),
  de             integer not null check (de between 1 and 5),
  enlace_id      uuid references public.conta_recobro_enlace(id) on delete set null,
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
  asunto         text
);
create unique index if not exists conta_recobro_aviso_uno on public.conta_recobro_aviso (recibo_id, n) where estado in ('enviando', 'enviado');
create index if not exists conta_recobro_aviso_empresa on public.conta_recobro_aviso (company_id, creado_at desc);
comment on table public.conta_recobro_aviso is
  'R24c · Cada aviso de recobro: qué aviso es (n de de), a qué correo, quién lo confirmó y cuándo, y el resultado. Solo lo escriben conta_recobro_aviso_empezar (con la sesión de quien confirma) y conta_recobro_aviso_resultado (el servidor).';
alter table public.conta_recobro_aviso enable row level security;
drop policy if exists conta_recobro_aviso_leer on public.conta_recobro_aviso;
create policy conta_recobro_aviso_leer on public.conta_recobro_aviso for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_aviso from anon, authenticated;
grant select on public.conta_recobro_aviso to authenticated;
grant all on public.conta_recobro_aviso to service_role;

create table if not exists public.conta_recobro_parada (
  recibo_id   uuid primary key references public.conta_recibo_control(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  company_id  uuid not null references public.company(id) on delete cascade,
  parada      text not null check (parada in ('dice_que_ha_pagado', 'pausado')),
  por         text,
  at          timestamptz not null default now()
);
comment on table public.conta_recobro_parada is 'R24c · Un recobro parado a mano: «Dice que ha pagado» (se espera a ver el dinero) o pausado por QBO.';
alter table public.conta_recobro_parada enable row level security;
drop policy if exists conta_recobro_parada_leer on public.conta_recobro_parada;
create policy conta_recobro_parada_leer on public.conta_recobro_parada for select to authenticated using (public.belongs_to_account(account_id));
revoke all on public.conta_recobro_parada from anon, authenticated;
grant select on public.conta_recobro_parada to authenticated;
grant all on public.conta_recobro_parada to service_role;

-- 3 · Piezas ------------------------------------------------------------------------------------------------------------------
create or replace function public._conta_recobro_correo(p text) returns text language sql immutable as $$
  select case when lower(btrim(coalesce(p, ''))) ~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' then lower(btrim(p)) end $$;
revoke all on function public._conta_recobro_correo(text) from public, anon;

-- Las marcas del texto del aviso. Devuelve la primera que no vale (null: todas valen).
create or replace function public._conta_recobro_marca_mala(p text) returns text language sql immutable as $$
  select m[1] from regexp_matches(coalesce(p, ''), '\{([^}]*)\}', 'g') m
   where m[1] not in ('cliente', 'mes', 'importe', 'recargo', 'total', 'enlace', 'empresa', 'aviso') limit 1 $$;
revoke all on function public._conta_recobro_marca_mala(text) from public, anon;

create or replace function public._conta_recobro_empresa(p_company uuid) returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(trade_name), ''), nullif(btrim(legal_name), ''), 'la empresa') from public.company where id = p_company $$;
revoke all on function public._conta_recobro_empresa(uuid) from public, anon, authenticated;

-- ¿Hay TPV para el enlace? null: sí. Si no, la frase para la pantalla.
create or replace function public._conta_recobro_falta_tpv(p_company uuid) returns text language sql stable security definer set search_path = public as $$
  select case when public._s01_proveedor_enlace(p_company) = 'redsys' then null
              else format('Falta el TPV de %s en Ajustes › Cobros: sin él no hay enlace de pago y no se puede enviar ningún aviso.', public._conta_recobro_empresa(p_company)) end $$;
revoke all on function public._conta_recobro_falta_tpv(uuid) from public, anon, authenticated;

create or replace function public._conta_recobro_hoy() returns date language sql stable as $$ select (now() at time zone 'Europe/Madrid')::date $$;

-- La deuda real: lo cobrado del recibo por otra vía (las líneas «cobrado» que no son de GoCardless: transferencia, traspaso o
-- tarjeta, ya casadas) y, de GoCardless, solo el mismo cargo devuelto si llegara a cobrarse. Los demás cargos de GoCardless
-- del mes son otras cuotas, no pagan lo devuelto.
create or replace function public._conta_recobro_otra_via_cent(p_lineas jsonb) returns integer language sql immutable as $$
  select coalesce(sum((x->>'cent')::int), 0)::int
    from jsonb_array_elements(case when jsonb_typeof(p_lineas) = 'array' then p_lineas else '[]'::jsonb end) x
   where x->>'clase' = 'cobrado'
     and (coalesce(x->>'via', '') <> 'gocardless'
          or x->>'id' in (select d->>'id' from jsonb_array_elements(p_lineas) d where d->>'clase' = 'devuelto')) $$;
revoke all on function public._conta_recobro_otra_via_cent(jsonb) from public, anon;

-- ¿Puede salir el correo? Sale por el Gmail de la empresa, el mismo de las facturas (#889), y desde su dirección comprobada.
-- null: sí. Si no, la frase para la pantalla.
create or replace function public._conta_recobro_falta_gmail(p_company uuid) returns text language sql stable security definer set search_path = public as $$
  select case
    when g.estado = 'conectada' and g.desde is not null and g.desde_comprobado_at is not null then null
    when g.estado = 'reconectar' then 'Google ya no deja a Sumied enviar desde el Gmail de la empresa: vuelve a conectarlo en Ajustes › Ejercicio › «Envío de facturas a clientes». Hasta entonces no sale ningún aviso.'
    when g.estado = 'conectada' then 'Falta comprobar desde qué dirección sale el correo de la empresa (el correo de prueba), en Ajustes › Ejercicio › «Envío de facturas a clientes». Hasta entonces no sale ningún aviso.'
    else 'Los avisos salen desde el Gmail de la empresa, el mismo de las facturas, y aún no está conectado: se conecta en Ajustes › Ejercicio › «Envío de facturas a clientes». Hasta entonces no sale ningún aviso.' end
  from (select 1) uno left join public.conta_envio_gmail g on g.company_id = p_company $$;
revoke all on function public._conta_recobro_falta_gmail(uuid) from public, anon, authenticated;

create or replace function public._conta_recobro_gmail_desde(p_company uuid) returns text language sql stable security definer set search_path = public as $$
  select desde from public.conta_envio_gmail where company_id = p_company and estado = 'conectada' and desde_comprobado_at is not null $$;
revoke all on function public._conta_recobro_gmail_desde(uuid) from public, anon, authenticated;

-- 4 · Leer (la pantalla) ------------------------------------------------------------------------------------------------------
create or replace function public.conta_recobro_leer(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_cuenta uuid; a public.conta_recobro_ajuste; v_desde text; v_lista jsonb;
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = p_company;
  v_desde := to_char((public._conta_recobro_hoy() - interval '3 months')::date, 'YYYY-MM');
  select coalesce(jsonb_agg(x order by x->>'cliente', x->>'mes'), '[]'::jsonb) into v_lista from (
    select jsonb_build_object(
      'id', r.id, 'party_id', r.party_id, 'cliente', coalesce(p.name, 'Cliente sin nombre'), 'mes', r.mes, 'estado', r.estado,
      'devuelto_cent', r.devuelto_cent, 'otra_via_cent', least(public._conta_recobro_otra_via_cent(r.lineas), r.devuelto_cent),
      'otra_via', (select string_agg(distinct x->>'via', ', ') from jsonb_array_elements(r.lineas) x where x->>'clase' = 'cobrado' and coalesce(x->>'via', '') <> 'gocardless'),
      'otra_via_el', (select max(x->>'fecha') from jsonb_array_elements(r.lineas) x where x->>'clase' = 'cobrado' and coalesce(x->>'via', '') <> 'gocardless'),
      'sin_cargo', r.sin_cargo, 'devuelto_el', r.devuelto_el, 'motivo', r.motivo_devuelto,
      'correo', nullif(btrim(f.email), ''), 'correo_vale', public._conta_recobro_correo(f.email) is not null,
      'parada', pa.parada, 'parada_por', pa.por, 'parada_at', pa.at,
      'avisos', coalesce((select jsonb_agg(jsonb_build_object('n', v.n, 'de', v.de, 'estado', v.estado, 'el', (v.creado_at at time zone 'Europe/Madrid')::date,
                                    'at', v.creado_at, 'quien', v.quien_nombre, 'para', v.para, 'motivo', v.motivo, 'a_mano', v.a_mano) order by v.creado_at)
                           from public.conta_recobro_aviso v where v.recibo_id = r.id), '[]'::jsonb),
      'enlace', (select jsonb_build_object('estado', e.estado, 'total_cent', e.total_cent, 'banco_dice_at', e.banco_dice_at, 'pagado_at', e.pagado_at, 'pagado_ref', e.pagado_ref)
                   from public.conta_recobro_enlace e where e.recibo_id = r.id and e.estado <> 'anulado' order by e.creado_at desc limit 1)) x
      from public.conta_recibo_control r
      left join public.party p on p.id = r.party_id
      left join public.customer_fiscal f on f.party_id = r.party_id
      left join public.conta_recobro_parada pa on pa.recibo_id = r.id
     where r.company_id = p_company and r.mes >= v_desde and r.devuelto_cent > 0 and r.estado in ('devuelto', 'reclamado', 'pagado', 'incobrable')
  ) s;
  return jsonb_build_object(
    'hoy', public._conta_recobro_hoy(),
    'empresa', public._conta_recobro_empresa(p_company),
    'empresa_correo', public._conta_recobro_correo((select email from public.company where id = p_company)),
    'es_admin', public.current_user_is_admin_of(v_cuenta),
    'ajustes', jsonb_build_object('cada_dias', coalesce(a.cada_dias, 3), 'avisos', coalesce(a.avisos, 3), 'reclamar_solo', coalesce(a.reclamar_solo, false),
                                  'reclamar_solo_at', a.reclamar_solo_at, 'reclamar_solo_por', a.reclamar_solo_por, 'asunto', a.asunto, 'cuerpo', a.cuerpo,
                                  'cambiado_at', a.cambiado_at, 'cambiado_por', a.cambiado_por),
    'falta_tpv', public._conta_recobro_falta_tpv(p_company),
    'falta_gmail', public._conta_recobro_falta_gmail(p_company),
    'gmail_desde', public._conta_recobro_gmail_desde(p_company),
    'recibos', v_lista);
end $$;
revoke all on function public.conta_recobro_leer(uuid) from public, anon;
grant execute on function public.conta_recobro_leer(uuid) to authenticated;

-- 5 · Los ajustes (administrador o encargado) y «Reclamar solo» (solo un administrador) --------------------------------------
create or replace function public.conta_recobro_ajustes_guardar(p_company uuid, p_cada_dias integer, p_avisos integer, p_asunto text, p_cuerpo text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_mala text; v_cuerpo text := nullif(btrim(coalesce(p_cuerpo, '')), '');
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(v_cuenta) then
    raise exception 'Solo un administrador o un encargado cambia los avisos de los impagados.' using errcode = '42501';
  end if;
  if p_cada_dias is null or p_cada_dias < 1 or p_cada_dias > 15 then raise exception 'Entre aviso y aviso, de 1 a 15 días.' using errcode = '22023'; end if;
  if p_avisos is null or p_avisos < 1 or p_avisos > 5 then raise exception 'De 1 a 5 avisos.' using errcode = '22023'; end if;
  v_mala := coalesce(public._conta_recobro_marca_mala(p_asunto), public._conta_recobro_marca_mala(p_cuerpo));
  if v_mala is not null then
    raise exception 'El texto lleva «{%}», que no se puede rellenar: usa {cliente}, {mes}, {importe}, {recargo}, {total}, {enlace}, {empresa} o {aviso}.', v_mala using errcode = '22023';
  end if;
  if v_cuerpo is not null and position('{enlace}' in v_cuerpo) = 0 then raise exception 'El texto tiene que llevar {enlace}: es por donde paga el cliente.' using errcode = '22023'; end if;
  if length(coalesce(p_asunto, '')) > 200 then raise exception 'El asunto es demasiado largo (200 letras como mucho).' using errcode = '22023'; end if;
  if length(coalesce(p_cuerpo, '')) > 4000 then raise exception 'El texto es demasiado largo (4.000 letras como mucho).' using errcode = '22023'; end if;
  insert into public.conta_recobro_ajuste (company_id, account_id, cada_dias, avisos, asunto, cuerpo, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, p_cada_dias, p_avisos, nullif(btrim(coalesce(p_asunto, '')), ''), v_cuerpo, now(), v_quien)
  on conflict (company_id) do update set cada_dias = excluded.cada_dias, avisos = excluded.avisos, asunto = excluded.asunto, cuerpo = excluded.cuerpo,
    cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('frase', format('Guardado: %s %s, cada %s %s.', p_avisos, case when p_avisos = 1 then 'aviso' else 'avisos' end, p_cada_dias,
                                            case when p_cada_dias = 1 then 'día' else 'días' end));
end $$;
revoke all on function public.conta_recobro_ajustes_guardar(uuid, integer, integer, text, text, text) from public, anon;
grant execute on function public.conta_recobro_ajustes_guardar(uuid, integer, integer, text, text, text) to authenticated;

create or replace function public.conta_recobro_reclamar_solo(p_company uuid, p_encendido boolean, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select account_id into v_cuenta from public.company where id = p_company;
  if v_cuenta is null or not public.belongs_to_account(v_cuenta) then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_of(v_cuenta) then
    raise exception 'Solo un administrador de la cuenta enciende o apaga «Reclamar solo».' using errcode = '42501';
  end if;
  insert into public.conta_recobro_ajuste (company_id, account_id, reclamar_solo, reclamar_solo_at, reclamar_solo_por, cambiado_at, cambiado_por)
  values (p_company, v_cuenta, coalesce(p_encendido, false), now(), v_quien, now(), v_quien)
  on conflict (company_id) do update set reclamar_solo = excluded.reclamar_solo, reclamar_solo_at = now(), reclamar_solo_por = v_quien, cambiado_at = now(), cambiado_por = v_quien;
  return jsonb_build_object('reclamar_solo', coalesce(p_encendido, false),
    'frase', case when p_encendido then 'Encendido: los avisos de cada día salen cuando una persona los confirma.'
                  else 'Apagado: no sale ningún aviso, tampoco confirmándolo.' end);
end $$;
revoke all on function public.conta_recobro_reclamar_solo(uuid, boolean, text) from public, anon;
grant execute on function public.conta_recobro_reclamar_solo(uuid, boolean, text) to authenticated;

-- 6 · Parar, seguir e incobrable (administrador o encargado) ----------------------------------------------------------------
create or replace function public.conta_recobro_parar(p_recibo uuid, p_parada text, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.conta_recibo_control; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor()); v_texto text;
begin
  select * into r from public.conta_recibo_control where id = p_recibo;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then raise exception 'Solo un administrador o un encargado para o sigue un recobro.' using errcode = '42501'; end if;
  if p_parada is not null and p_parada not in ('dice_que_ha_pagado', 'pausado') then raise exception 'Se para por «dice_que_ha_pagado» o «pausado».' using errcode = '22023'; end if;
  if p_parada is null then
    delete from public.conta_recobro_parada where recibo_id = p_recibo;
    v_texto := 'El recobro sigue: vuelven a tocar los avisos.';
  else
    insert into public.conta_recobro_parada (recibo_id, account_id, company_id, parada, por, at) values (p_recibo, r.account_id, r.company_id, p_parada, v_quien, now())
    on conflict (recibo_id) do update set parada = excluded.parada, por = excluded.por, at = now();
    v_texto := case p_parada when 'dice_que_ha_pagado' then 'Parado: el cliente dice que ha pagado. Se espera a ver el dinero en el banco.' else 'Parado: QBO lo ha pausado.' end;
  end if;
  insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien) values (r.account_id, r.company_id, r.id, r.estado, r.estado, v_texto, v_quien);
  return jsonb_build_object('frase', v_texto);
end $$;
revoke all on function public.conta_recobro_parar(uuid, text, text) from public, anon;
grant execute on function public.conta_recobro_parar(uuid, text, text) to authenticated;

create or replace function public.conta_recobro_incobrable(p_recibo uuid, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.conta_recibo_control; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then raise exception 'Solo un administrador o un encargado da un recibo por incobrable.' using errcode = '42501'; end if;
  if r.estado not in ('devuelto', 'reclamado') then raise exception 'Solo un recibo devuelto o reclamado pasa a incobrable (este está «%»).', r.estado using errcode = '22023'; end if;
  update public.conta_recibo_control set estado = 'incobrable', cambiado_at = now() where id = r.id;
  update public.conta_recobro_enlace set estado = 'anulado' where recibo_id = r.id and estado = 'abierto';
  insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
  values (r.account_id, r.company_id, r.id, r.estado, 'incobrable', 'QBO lo da por incobrable: no salen más avisos y el enlace de pago deja de valer.', v_quien);
  return jsonb_build_object('frase', 'Dado por incobrable: no salen más avisos.');
end $$;
revoke all on function public.conta_recobro_incobrable(uuid, text) from public, anon;
grant execute on function public.conta_recobro_incobrable(uuid, text) to authenticated;

-- 7 · LA PUERTA del aviso (con la sesión de quien confirma) ------------------------------------------------------------------
-- No manda nada: dice que no (y no apunta nada) o deja el aviso «enviando», con su enlace, y devuelve lo que necesita el
-- servidor para mandarlo. El correo de destino lo pone la base (la ficha), nunca la pantalla.
create or replace function public.conta_recobro_aviso_empezar(p_recibo uuid, p_a_mano boolean default false, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r public.conta_recibo_control; a public.conta_recobro_ajuste; v_quien text := coalesce(p_quien_nombre, public.conta_nombre_actor());
        v_para text; v_falta text; v_hechos int; v_ultimo date; v_n int; v_cada int; v_de int; e public.conta_recobro_enlace; v_aviso uuid; v_cliente text;
        v_debe int; v_desde text;
begin
  select * into r from public.conta_recibo_control where id = p_recibo for update;
  if r.id is null or not public.belongs_to_account(r.account_id) then raise exception 'Ese recibo no está.' using errcode = 'P0002'; end if;
  if not public.current_user_is_admin_or_manager_of(r.account_id) then raise exception 'Solo un administrador o un encargado confirma un aviso.' using errcode = '42501'; end if;
  select * into a from public.conta_recobro_ajuste where company_id = r.company_id;
  if not coalesce(a.reclamar_solo, false) then
    raise exception '«Reclamar solo» está apagado: no sale ningún aviso, tampoco confirmándolo. Lo enciende un administrador en Ajustes › Cobros.' using errcode = '22023';
  end if;
  v_falta := public._conta_recobro_falta_tpv(r.company_id);
  if v_falta is not null then raise exception '%', v_falta using errcode = '22023'; end if;
  v_falta := public._conta_recobro_falta_gmail(r.company_id);
  if v_falta is not null then raise exception '%', v_falta using errcode = '22023'; end if;
  v_desde := public._conta_recobro_gmail_desde(r.company_id);
  if r.estado not in ('devuelto', 'reclamado') or r.devuelto_cent <= 0 then
    raise exception 'Este recibo no está devuelto (está «%»): no se le reclama.', r.estado using errcode = '22023';
  end if;
  if exists (select 1 from public.conta_recobro_parada where recibo_id = r.id) then
    raise exception 'Este recobro está parado: primero «Seguir con los avisos».' using errcode = '22023';
  end if;
  select coalesce(nullif(btrim(name), ''), 'cliente') into v_cliente from public.party where id = r.party_id;
  -- La deuda real: lo pagado por otra vía no se reclama.
  v_debe := r.devuelto_cent - public._conta_recobro_otra_via_cent(r.lineas);
  if v_debe <= 0 then
    raise exception '% ya lo ha pagado por otra vía (transferencia o tarjeta): no se le reclama.', v_cliente using errcode = '22023';
  end if;
  v_para := public._conta_recobro_correo((select email from public.customer_fiscal where party_id = r.party_id));
  if v_para is null then raise exception 'Falta el correo de % en su ficha: sin él no se le puede avisar.', v_cliente using errcode = '22023'; end if;
  if exists (select 1 from public.conta_recobro_aviso where recibo_id = r.id and estado = 'enviando' and creado_at > now() - interval '10 minutes') then
    raise exception 'Ya hay un aviso a % saliendo ahora mismo.', v_cliente using errcode = '22023';
  end if;
  v_cada := coalesce(a.cada_dias, 3); v_de := coalesce(a.avisos, 3);
  select count(*), max((creado_at at time zone 'Europe/Madrid')::date) into v_hechos, v_ultimo from public.conta_recobro_aviso where recibo_id = r.id and estado = 'enviado';
  v_n := v_hechos + 1;
  if v_n > v_de then raise exception 'Ya se le han mandado los % avisos: ahora lo decide QBO.', v_de using errcode = '22023'; end if;
  if v_ultimo is not null and v_ultimo >= public._conta_recobro_hoy() then
    raise exception 'A % ya se le ha mandado un aviso hoy: nunca dos el mismo día.', v_cliente using errcode = '22023';
  end if;
  -- El enlace: el vivo del recibo si es por lo mismo; si lo devuelto ha cambiado, se anula y se hace otro.
  select * into e from public.conta_recobro_enlace where recibo_id = r.id and estado in ('abierto', 'banco_dice_pagado');
  if e.id is not null and e.estado = 'banco_dice_pagado' then
    raise exception 'El banco ya dice que % ha pagado con el enlace: se espera a ver el dinero, no se le reclama.', v_cliente using errcode = '22023';
  end if;
  if e.id is not null and e.devuelto_cent <> v_debe then
    update public.conta_recobro_enlace set estado = 'anulado' where id = e.id;
    e := null;
  end if;
  if e.id is null then
    insert into public.conta_recobro_enlace (account_id, company_id, recibo_id, token, devuelto_cent, recargo_cent, total_cent)
    values (r.account_id, r.company_id, r.id, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), v_debe, 200, v_debe + 200)
    returning * into e;
  end if;
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, enlace_id, para, a_mano, quien_id, quien_nombre)
  values (r.account_id, r.company_id, r.id, v_n, v_de, e.id, v_para, coalesce(p_a_mano, false), auth.uid(), v_quien)
  returning id into v_aviso;
  return jsonb_build_object('aviso', v_aviso, 'para', v_para, 'token', e.token, 'n', v_n, 'de', v_de, 'mes', r.mes, 'cliente', v_cliente,
    'devuelto_cent', e.devuelto_cent, 'recargo_cent', e.recargo_cent, 'total_cent', e.total_cent,
    'empresa', public._conta_recobro_empresa(r.company_id), 'empresa_correo', public._conta_recobro_correo((select email from public.company where id = r.company_id)),
    'asunto', a.asunto, 'cuerpo', a.cuerpo, 'account_id', r.account_id, 'company_id', r.company_id, 'gmail_desde', v_desde);
end $$;
revoke all on function public.conta_recobro_aviso_empezar(uuid, boolean, text) from public, anon;
grant execute on function public.conta_recobro_aviso_empezar(uuid, boolean, text) to authenticated;

-- El resultado (solo el servidor). Enviado: el recibo pasa a «reclamado» (si estaba devuelto) y queda en su historial.
create or replace function public.conta_recobro_aviso_resultado(p_aviso uuid, p_ok boolean, p_proveedor_id text, p_motivo text, p_remitente text, p_asunto text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v public.conta_recobro_aviso; r public.conta_recibo_control; v_a text;
begin
  select * into v from public.conta_recobro_aviso where id = p_aviso for update;
  if v.id is null then raise exception 'Ese aviso no está.' using errcode = 'P0002'; end if;
  if v.estado <> 'enviando' then return jsonb_build_object('hecho', false, 'motivo', 'ya_resuelto'); end if;
  update public.conta_recobro_aviso set estado = case when p_ok then 'enviado' else 'fallo' end, proveedor_id = p_proveedor_id, motivo = p_motivo,
    remitente = p_remitente, asunto = p_asunto, resuelto_at = now() where id = v.id;
  if p_ok then
    select * into r from public.conta_recibo_control where id = v.recibo_id for update;
    v_a := case when r.estado = 'devuelto' then 'reclamado' else r.estado end;
    if v_a <> r.estado then update public.conta_recibo_control set estado = v_a, cambiado_at = now() where id = r.id; end if;
    insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
    values (r.account_id, r.company_id, r.id, r.estado, v_a,
            format('Aviso %s de %s enviado a %s, con el enlace de pago. Lo confirmó %s%s.', v.n, v.de, v.para, coalesce(v.quien_nombre, 'una persona'),
                   case when v.a_mano then ' («Reclamar»)' else ' (la lista del día)' end), v.quien_nombre);
  end if;
  return jsonb_build_object('hecho', true);
end $$;
revoke all on function public.conta_recobro_aviso_resultado(uuid, boolean, text, text, text, text) from public, anon, authenticated;
grant execute on function public.conta_recobro_aviso_resultado(uuid, boolean, text, text, text, text) to service_role;

-- 8 · El enlace de pago (la página pagar.html?r=… y conta-pago) ---------------------------------------------------------------
create or replace function public.conta_recobro_enlace_ver(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare e public.conta_recobro_enlace; r public.conta_recibo_control; co public.company;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into e from public.conta_recobro_enlace where token = p_token;
  if e.id is null then return jsonb_build_object('estado', 'no_existe'); end if;
  select * into r from public.conta_recibo_control where id = e.recibo_id;
  select * into co from public.company where id = e.company_id;
  return jsonb_build_object(
    'estado', case when e.estado in ('pagado', 'banco_dice_pagado') then 'pagado' when e.estado = 'anulado' or r.estado in ('pagado', 'incobrable') then 'anulado'
                   when public._s01_proveedor_enlace(e.company_id) <> 'redsys' or public._s01_proveedor_enlace(e.company_id) is null then 'sin_cobro' else 'abierto' end,
    'empresa', public._conta_recobro_empresa(e.company_id), 'color', co.color, 'mes', r.mes,
    'devuelto', e.devuelto_cent / 100.0, 'recargo', e.recargo_cent / 100.0, 'total', e.total_cent / 100.0,
    'proveedor', 'redsys', 'metodos', public._s01_metodos_enlace(e.company_id));
end $$;
revoke all on function public.conta_recobro_enlace_ver(text) from public;
grant execute on function public.conta_recobro_enlace_ver(text) to anon, authenticated;

create or replace function public.conta_recobro_enlace_datos(p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('enlace', e.id, 'estado', e.estado, 'empresa_id', e.company_id, 'mes', r.mes, 'total', e.total_cent / 100.0,
                            'empresa', public._conta_recobro_empresa(e.company_id), 'recibo_estado', r.estado,
                            'proveedor', public._s01_proveedor_enlace(e.company_id))
    from public.conta_recobro_enlace e join public.conta_recibo_control r on r.id = e.recibo_id
   where e.token = p_token $$;
revoke all on function public.conta_recobro_enlace_datos(text) from public, anon, authenticated;
grant execute on function public.conta_recobro_enlace_datos(text) to service_role;

create or replace function public.conta_recobro_enlace_pedido(p_token text, p_importe_cent integer)
returns text language plpgsql security definer set search_path = public as $$
declare e public.conta_recobro_enlace; v_pedido text; i int := 0;
begin
  select * into e from public.conta_recobro_enlace where token = p_token and estado = 'abierto';
  if e.id is null then raise exception 'Ese enlace no está abierto.' using errcode = 'P0002'; end if;
  if p_importe_cent <> e.total_cent then raise exception 'El importe no es el del enlace.' using errcode = '22023'; end if;
  loop
    i := i + 1;
    v_pedido := to_char(now() at time zone 'Europe/Madrid', 'YYMMDDHH24') || lpad(floor(random() * 10000)::int::text, 4, '0');
    if not exists (select 1 from public.conta_enlace_pago_intento where pedido = v_pedido) then
      begin
        insert into public.conta_recobro_enlace_intento (pedido, enlace_id, importe_cent) values (v_pedido, e.id, p_importe_cent);
        exit;
      exception when unique_violation then null;
      end;
    end if;
    if i >= 20 then raise exception 'No se ha podido dar un número de pedido.' using errcode = 'P0001'; end if;
  end loop;
  update public.conta_recobro_enlace set pedido = v_pedido where id = e.id;
  return v_pedido;
end $$;
revoke all on function public.conta_recobro_enlace_pedido(text, integer) from public, anon, authenticated;
grant execute on function public.conta_recobro_enlace_pedido(text, integer) to service_role;

-- 9 · El aviso del banco (Redsys) y casar con el dinero ----------------------------------------------------------------------
create or replace function public.conta_recobro_redsys_aviso_datos(p_pedido text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('empresa', e.company_id, 'enlace', e.id, 'comercio', rs.comercio, 'cobra', rs.cobra,
                            'clave', (select s.decrypted_secret from vault.decrypted_secrets s where s.id = rs.clave_ref))
    from public.conta_recobro_enlace_intento i
    join public.conta_recobro_enlace e on e.id = i.enlace_id
    left join public.conta_cobro_redsys rs on rs.company_id = e.company_id
   where i.pedido = p_pedido $$;
revoke all on function public.conta_recobro_redsys_aviso_datos(text) from public, anon, authenticated;
grant execute on function public.conta_recobro_redsys_aviso_datos(text) to service_role;

-- El banco dice que ha pagado: el enlace queda «banco_dice_pagado». El recibo NO pasa a pagado: se espera al dinero.
create or replace function public.conta_recobro_banco_dice(p_pedido text, p_comercio text, p_importe numeric)
returns jsonb language plpgsql security definer set search_path = public as $$
declare i public.conta_recobro_enlace_intento; e public.conta_recobro_enlace; r public.conta_recibo_control; v_cent int := round(coalesce(p_importe, 0) * 100)::int;
begin
  select * into i from public.conta_recobro_enlace_intento where pedido = p_pedido;
  if i.pedido is null then return jsonb_build_object('hecho', false, 'motivo', 'no_existe'); end if;
  select * into e from public.conta_recobro_enlace where id = i.enlace_id for update;
  if not exists (select 1 from public.conta_cobro_redsys where company_id = e.company_id and comercio = p_comercio) then
    return jsonb_build_object('hecho', false, 'motivo', 'otro_comercio');
  end if;
  if e.estado <> 'abierto' then return jsonb_build_object('hecho', false, 'motivo', 'ya_' || e.estado); end if;
  update public.conta_recobro_enlace set estado = 'banco_dice_pagado', banco_dice_at = now(), banco_dice_cent = v_cent, pedido = p_pedido where id = e.id;
  select * into r from public.conta_recibo_control where id = e.recibo_id;
  insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
  values (r.account_id, r.company_id, r.id, r.estado, r.estado,
          format('El banco dice que ha pagado %s € con el enlace (pedido %s). Se espera a ver el dinero en el banco para darlo por pagado.',
                 replace(to_char(v_cent / 100.0, 'FM999999990.00'), '.', ','), p_pedido), 'El banco (TPV)');
  return jsonb_build_object('hecho', true, 'cent', v_cent);
end $$;
revoke all on function public.conta_recobro_banco_dice(text, text, numeric) from public, anon, authenticated;
grant execute on function public.conta_recobro_banco_dice(text, text, numeric) to service_role;

-- Casar con el dinero: un enlace que el banco dice pagado pasa a «pagado» (y su recibo también) solo cuando hay UN pago con
-- tarjeta del mismo día y el mismo importe, con su abono ya en el banco (movimiento) y la referencia WEB<comercio> del TPV
-- de la empresa, que no esté ya casado con otro enlace. Si hay dos iguales, no se adivina: se queda esperando.
create or replace function public.conta_recobro_casar(p_company uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e record; t record; v_n int := 0; v_casados int := 0; r public.conta_recibo_control; v_comercio text;
begin
  select comercio into v_comercio from public.conta_cobro_redsys where company_id = p_company;
  if v_comercio is null then return jsonb_build_object('casados', 0, 'frase', 'Sin TPV: nada que casar.'); end if;
  for e in select * from public.conta_recobro_enlace where company_id = p_company and estado = 'banco_dice_pagado' loop
    select count(*) into v_n
      from public.conta_banco_cobro_tarjeta x
      join public.bank_movement m on m.id = x.movement_id
     where x.company_id = p_company and round(x.importe * 100)::int = e.banco_dice_cent
       and (x.pagado_en at time zone 'Europe/Madrid')::date = (e.banco_dice_at at time zone 'Europe/Madrid')::date
       and coalesce(public._conta_recobro_referencia(m.bank_concept), '') ~ ('^WEB' || v_comercio || '([^0-9]|$)')
       and not exists (select 1 from public.conta_recobro_enlace o where o.pagado_mov = x.movement_id and o.pagado_tarjeta = x.pagado_en);
    if v_n <> 1 then continue; end if;
    select x.movement_id, x.pagado_en, public._conta_recobro_referencia(m.bank_concept) referencia into t
      from public.conta_banco_cobro_tarjeta x
      join public.bank_movement m on m.id = x.movement_id
     where x.company_id = p_company and round(x.importe * 100)::int = e.banco_dice_cent
       and (x.pagado_en at time zone 'Europe/Madrid')::date = (e.banco_dice_at at time zone 'Europe/Madrid')::date
       and coalesce(public._conta_recobro_referencia(m.bank_concept), '') ~ ('^WEB' || v_comercio || '([^0-9]|$)')
       and not exists (select 1 from public.conta_recobro_enlace o where o.pagado_mov = x.movement_id and o.pagado_tarjeta = x.pagado_en);
    update public.conta_recobro_enlace set estado = 'pagado', pagado_at = now(), pagado_mov = t.movement_id, pagado_tarjeta = t.pagado_en, pagado_ref = t.referencia where id = e.id;
    select * into r from public.conta_recibo_control where id = e.recibo_id for update;
    if r.estado <> 'pagado' then
      update public.conta_recibo_control set estado = 'pagado', cambiado_at = now() where id = r.id;
    end if;
    insert into public.conta_recibo_control_evento (account_id, company_id, recibo_id, de, a, texto, quien)
    values (r.account_id, r.company_id, r.id, r.estado, 'pagado',
            format('Pagado con el enlace: el dinero está en el banco (abono %s).', t.referencia), 'Sumied');
    v_casados := v_casados + 1;
  end loop;
  return jsonb_build_object('casados', v_casados, 'frase', format('Recobro: %s %s con el dinero en el banco.', v_casados, case when v_casados = 1 then 'enlace pagado' else 'enlaces pagados' end));
end $$;
revoke all on function public.conta_recobro_casar(uuid) from public, anon, authenticated;
grant execute on function public.conta_recobro_casar(uuid) to service_role;
