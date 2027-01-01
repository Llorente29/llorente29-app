-- supabase/staging/sql/20270101_s0b9pl_bs2_cambiar_desde_bitrix_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de BS2 (20270101T1200). Todo en ROLLBACK. Datos INVENTADOS (T11).
--   1. Precio propio de UN mes desde la pestaña: lo guarda conta_linea_precio_guardar (la de la ventana de cobros), con su
--      motivo; el mes siguiente vuelve al de antes.
--   2. Precio propio de UNOS meses (desde, hasta): igual, sin pisar el anterior.
--   3. Sin motivo, sin mes de inicio, un mes pasado, o una línea de otro cliente: no se hace nada.
--   4. «Siempre» (sin duración) sigue como antes: el precio del cliente en la tarifa.
--   5. En la lista de cambios de la aprobación (conta_cobro_quien_prepara), lo de la pestaña dice «Bitrix» y lo que hace otra
--      persona en Sumied dice «Sumied»; el resto de la salida sigue igual.
--   6. La vuelta atrás deja las dos funciones como estaban (sin «donde»).
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA BS2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true), set_config('request.jwt.claim.role', 'service_role', true);

create temp table _u on commit drop as
select p.account_id as cuenta, p.user_id as usuario, lower(u.email) as correo,
       (select c.id from public.company c where c.account_id = p.account_id and c.is_active order by c.created_at limit 1) as empresa,
       null::uuid as cliente, null::uuid as servicio, null::uuid as linea, null::uuid as linea_otro, null::uuid as otra_persona
  from public.user_profiles p join auth.users u on u.id = p.user_id
 where p.active and p.role in ('admin', 'manager') and u.email is not null
   and exists (select 1 from public.company c where c.account_id = p.account_id and c.is_active)
 order by p.created_at limit 1;

do $$
declare a uuid := (select cuenta from _u); e uuid := (select empresa from _u); c1 uuid; c2 uuid; s uuid; l uuid; l2 uuid; otra uuid := 'b0000000-0000-4000-8000-000000000b52';
        antes date := (date_trunc('month', current_date) - interval '2 month')::date;
begin
  if a is null or e is null then raise exception 'PRUEBA BS2 · 0: la base no tiene una persona con empresa.'; end if;
  insert into public.conta_crm (account_id, crm, entorno, portal) values (a, 'bitrix24', 'pruebas', 'bs2-prueba-a.bitrix24.es')
  on conflict (account_id, crm) do update set portal = excluded.portal;
  insert into public.conta_gestoria_ajustes (company_id, account_id, mitad_de_mes, cambios_de_tarifa) values (e, a, 'mes_entero', true)
  on conflict (company_id) do update set cambios_de_tarifa = true;
  insert into public.party (account_id, name, tax_id) values (a, 'Cliente Prueba BS2, S.L.', 'B00000052') returning id into c1;
  insert into public.party (account_id, name, tax_id) values (a, 'Otro Cliente Prueba BS2, S.L.', 'B00000053') returning id into c2;
  insert into public.conta_gestoria_ficha (account_id, crm, tipo_ficha, id_externo, de_empresa, party_id, situacion, ficha)
  values (a, 'bitrix24', 'empresa', '99052', '', c1, 'activo', '{}');
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'gestoria bs2', 'Gestoría de prueba BS2', 'fijo_mes') returning id into s;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, importe_propio, periodo, desde) values (a, e, c1, s, 'cuota', 'manual', 100, 'mes', antes) returning id into l;
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, tipo, origen, importe_propio, periodo, desde) values (a, e, c2, s, 'cuota', 'manual', 100, 'mes', antes) returning id into l2;
  -- Otra persona de la cuenta que cambia precios desde Sumied.
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', otra, 'authenticated', 'authenticated', 'otra.persona.bs2@bs2-prueba.test',
    extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (otra, a, 'admin', true, 'Otra persona BS2');
  update _u set cliente = c1, servicio = s, linea = l, linea_otro = l2, otra_persona = otra;
end $$;

-- Si la base aún no tiene PAP1 (pedir la aprobación), se pasa antes: BS2 reemplaza una de sus funciones.
select to_regprocedure('public.conta_cobro_quien_prepara(uuid,text)') is null as falta_pap1 \gset
\if :falta_pap1
\i supabase/migrations/20261231T1530_dj47ip_pap1_pedir_aprobacion.sql
\endif

\i supabase/migrations/20270101T1200_s0b9pl_bs2_cambiar_desde_bitrix.sql

create temp table _r (paso text, r jsonb) on commit drop;
grant all on _r to service_role; grant select on _u to service_role, authenticated;
set local role service_role;
do $$
declare u record; r jsonb; m1 date := (date_trunc('month', now() at time zone 'Europe/Madrid') + interval '1 month')::date; m2 date := (m1 + interval '1 month')::date;
        m4 date := (m1 + interval '3 months')::date; m5 date := (m1 + interval '4 months')::date; p text := 'bs2-prueba-a.bitrix24.es'; n int;
begin
  select * into u from _u;
  -- 3 · Lo que no se puede: nada.
  r := public.conta_bitrix_pestana_hacer(p, u.correo, 'empresa', '99052', 'tarifa', jsonb_build_object('linea', u.linea, 'precio', 80, 'motivo', ' ', 'duracion', 'mes', 'desde', m1));
  if r->>'estado' <> 'no_se_pudo' or r->>'frase' not like 'Di por qué%' then raise exception 'PRUEBA BS2 · 3: sin motivo tenía que fallar (%).', r; end if;
  r := public.conta_bitrix_pestana_hacer(p, u.correo, 'empresa', '99052', 'tarifa', jsonb_build_object('linea', u.linea, 'precio', 80, 'motivo', 'x', 'duracion', 'mes'));
  if r->>'estado' <> 'no_se_pudo' or r->>'frase' not like 'Di desde qué mes%' then raise exception 'PRUEBA BS2 · 3: sin mes tenía que fallar (%).', r; end if;
  r := public.conta_bitrix_pestana_hacer(p, u.correo, 'empresa', '99052', 'tarifa', jsonb_build_object('linea', u.linea, 'precio', 80, 'motivo', 'x', 'duracion', 'mes', 'desde', (m1 - interval '3 months')::date));
  if r->>'estado' <> 'no_se_pudo' or r->>'frase' not like '%pasado%' then raise exception 'PRUEBA BS2 · 3: un mes pasado tenía que fallar (%).', r; end if;
  r := public.conta_bitrix_pestana_hacer(p, u.correo, 'empresa', '99052', 'tarifa', jsonb_build_object('linea', u.linea_otro, 'precio', 80, 'motivo', 'x', 'duracion', 'mes', 'desde', m1));
  if r->>'estado' <> 'no_se_pudo' then raise exception 'PRUEBA BS2 · 3: la línea de otro cliente tenía que fallar (%).', r; end if;
  if exists (select 1 from public.conta_linea_precio_mes where account_id = u.cuenta) then raise exception 'PRUEBA BS2 · 3: algo se ha guardado sin deber.'; end if;
  r := public.conta_bitrix_pestana_hacer(p, u.correo, 'empresa', '99052', 'tarifa', jsonb_build_object('linea', u.linea, 'precio', 80, 'motivo', 'x', 'duracion', 'meses', 'desde', m1));
  if r->>'estado' <> 'no_se_pudo' or r->>'frase' not like 'Di hasta qué mes%' then raise exception 'PRUEBA BS2 · 3: «meses» sin «hasta» tenía que fallar (%).', r; end if;
  r := public.conta_bitrix_pestana_hacer(p, u.correo, 'empresa', '99052', 'tarifa', jsonb_build_object('linea', u.linea, 'precio', 80, 'motivo', 'x', 'duracion', 'Mes', 'desde', m1));
  if r->>'estado' <> 'no_se_pudo' or r->>'frase' not like 'No se sabe cuánto dura%' then raise exception 'PRUEBA BS2 · 3: una duración rara tenía que fallar (%).', r; end if;
  if exists (select 1 from public.conta_linea_precio_mes where account_id = u.cuenta) or exists (select 1 from public.conta_precio where account_id = u.cuenta and party_id is not null) then raise exception 'PRUEBA BS2 · 3: algo se ha guardado sin deber (2).'; end if;
  -- 1 · Un mes.
  r := public.conta_bitrix_pestana_hacer(p, u.correo, 'empresa', '99052', 'tarifa', jsonb_build_object('linea', u.linea, 'precio', 80, 'motivo', 'Un mes flojo', 'duracion', 'mes', 'desde', m1, 'hasta', m4));
  if r->>'estado' <> 'ok' then raise exception 'PRUEBA BS2 · 1: (%).', r; end if;
  if (public.conta_linea_al_mes(u.linea, m1), public.conta_linea_al_mes(u.linea, m2)) is distinct from (80::numeric, 100::numeric) then
    raise exception 'PRUEBA BS2 · 1: un mes: % y %, y el «hasta» tenía que ignorarse.', public.conta_linea_al_mes(u.linea, m1), public.conta_linea_al_mes(u.linea, m2);
  end if;
  -- 2 · Unos meses.
  r := public.conta_bitrix_pestana_hacer(p, u.correo, 'empresa', '99052', 'tarifa', jsonb_build_object('linea', u.linea, 'precio', 90, 'motivo', 'Tres meses', 'duracion', 'meses', 'desde', m2, 'hasta', m4));
  if r->>'estado' <> 'ok' then raise exception 'PRUEBA BS2 · 2: (%).', r; end if;
  if (select array_agg(public.conta_linea_al_mes(u.linea, (m1 + make_interval(months => g))::date) order by g) from generate_series(0, 4) g) is distinct from array[80, 90, 90, 90, 100]::numeric[] then
    raise exception 'PRUEBA BS2 · 2: meses mal: %', (select array_agg(public.conta_linea_al_mes(u.linea, (m1 + make_interval(months => g))::date) order by g) from generate_series(0, 4) g);
  end if;
  -- 4 · Siempre: como antes, el precio del cliente en la tarifa y ningún «precio por meses» nuevo.
  select count(*) into n from public.conta_linea_precio_mes where account_id = u.cuenta;
  r := public.conta_bitrix_pestana_hacer(p, u.correo, 'empresa', '99052', 'tarifa', jsonb_build_object('linea', u.linea, 'precio', 120, 'motivo', 'Desde siempre', 'desde', m5));
  insert into _r values ('siempre', r);
  if r->>'estado' <> 'ok' then raise exception 'PRUEBA BS2 · 4: (%).', r; end if;
  if (select count(*) from public.conta_linea_precio_mes where account_id = (select cuenta from _u)) <> n then raise exception 'PRUEBA BS2 · 4: «siempre» no tenía que tocar los precios por meses.'; end if;
  if r->>'frase' not like '%120,00 € al mes%' or r->>'frase' like '%en vez de%' then raise exception 'PRUEBA BS2 · 4: «siempre» no habla del precio del cliente en la tarifa (%).', r; end if;
  raise notice 'BS2 · 1 a 4: un mes, unos meses, lo que no se puede y «siempre» como antes. OK';
end $$;
reset role;

-- 5 · El «donde» de la lista de la aprobación. Otra persona cambia el precio desde Sumied.
select set_config('request.jwt.claims', json_build_object('sub', (select otra_persona from _u), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare u record; m6 date := (date_trunc('month', now() at time zone 'Europe/Madrid') + interval '6 months')::date;
begin
  select * into u from _u;
  perform public.conta_linea_precio_guardar(u.empresa, u.linea_otro, m6, m6, 70, 'Lo hace otra persona en Sumied', false);
end $$;
reset role;
-- En una sola transacción todo es «ahora»: se echa atrás un minuto, igual, lo hecho (la lista pide que haya pasado).
update public.conta_linea_precio_mes set created_at = created_at - interval '1 minute' where account_id = (select cuenta from _u);
update public.conta_bitrix_pestana_cambio set hecho_at = hecho_at - interval '1 minute' where account_id = (select cuenta from _u);
update public.conta_gestoria_cambio set cuando = cuando - interval '1 minute' where account_id = (select cuenta from _u);
select set_config('request.jwt.claims', json_build_object('sub', (select usuario from _u), 'role', 'authenticated')::text, true);
select set_config('folvy.cuenta_activa', (select usuario::text || ':' || cuenta::text from _u), true);
set local role authenticated;
do $$
declare u record; j jsonb; x jsonb; bitrix int := 0; sumied int := 0; mes text := to_char(date_trunc('month', now() at time zone 'Europe/Madrid') + interval '1 month', 'YYYY-MM');
begin
  select * into u from _u;
  j := public.conta_cobro_quien_prepara(u.empresa, mes);
  for x in select * from jsonb_array_elements(j->'cambios') loop
    if x->>'donde' not in ('Bitrix', 'Sumied') then raise exception 'PRUEBA BS2 · 5: «donde» raro: %', x; end if;
    if x->>'cliente' = 'Cliente Prueba BS2, S.L.' and x->>'donde' = 'Bitrix' then bitrix := bitrix + 1; end if;
    if x->>'cliente' = 'Otro Cliente Prueba BS2, S.L.' and x->>'donde' = 'Sumied' then sumied := sumied + 1; end if;
    if x->>'cliente' = 'Cliente Prueba BS2, S.L.' and x->>'donde' = 'Sumied' then raise exception 'PRUEBA BS2 · 5: lo de la pestaña sale como de Sumied: %', x; end if;
  end loop;
  if bitrix < 2 then raise exception 'PRUEBA BS2 · 5: los dos precios por meses hechos desde la pestaña tenían que salir «Bitrix» (salen %): %', bitrix, j->'cambios'; end if;
  if sumied <> 1 then raise exception 'PRUEBA BS2 · 5: el cambio de otra persona en Sumied tenía que salir «Sumied» (sale %): %', sumied, j->'cambios'; end if;
  if not (j ? 'n' and j ? 'mios' and j ? 'peticion' and j ? 'devuelta' and j ? 'aprobada' and j ? 'puedo_pedir') then raise exception 'PRUEBA BS2 · 5: falta algo de lo de antes: %', j; end if;
  raise notice 'BS2 · 5: la aprobación dice Bitrix (%) y Sumied (%). OK', bitrix, sumied;
end $$;
reset role;

-- 6 · La vuelta atrás.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/vuelta-atras/20270101T1200_s0b9pl_bs2_cambiar_desde_bitrix.down.sql
do $$ begin
  if pg_get_functiondef('public.conta_bitrix_pestana_hacer(text,text,text,text,text,jsonb)'::regprocedure) like '%duracion%'
     or pg_get_functiondef('public.conta_cobro_quien_prepara(uuid,text)'::regprocedure) like '%donde%' then
    raise exception 'PRUEBA BS2 · 6: la vuelta atrás no deja las funciones como estaban.';
  end if;
  raise notice 'BS2 · 6: la vuelta atrás deja las dos funciones. OK';
end $$;
rollback;
