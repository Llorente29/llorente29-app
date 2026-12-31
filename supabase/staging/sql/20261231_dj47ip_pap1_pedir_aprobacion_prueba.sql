-- supabase/staging/sql/20261231_dj47ip_pap1_pedir_aprobacion_prueba.sql
--
-- SOLO STAGING / BASE LOCAL. Prueba de PAP1 (20261231T1530_dj47ip_pap1_pedir_aprobacion). Todo en una transacción con ROLLBACK. Datos INVENTADOS (T11).
-- Una empresa con una encargada (prepara), una administradora (aprueba), otra que también aprueba y una persona de otra cuenta. Se comprueba: quién puede
-- pedir; a quién se avisa; que devolver pide motivo y permiso; que al aprobar la petición se cierra y queda escrito quién lo preparó; que preparar y
-- aprobar la misma persona no se impide pero se dice; que un cambio sin persona no cuenta; y que un fallo al apuntar no frena la aprobación.
-- sin usuario: la aprobación la guarda el servidor (service_role); las personas entran con sus claims.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PAP1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_pedir(uuid,text,integer,bigint,text)') is null then raise exception 'PRUEBA PAP1 · 0: falta la migración.'; end if;
end $$;
set local statement_timeout = '60s';
create or replace function pg_temp.como(sub text) returns void language sql as $$
  select set_config('request.jwt.claims', case when sub is null then '{"role":"service_role"}' else format('{"sub":"%s","role":"authenticated"}', sub) end, true),
         set_config('request.jwt.claim.sub', coalesce(sub, ''), true),
         set_config('request.jwt.claim.role', case when sub is null then 'service_role' else 'authenticated' end, true);
$$;
-- Falla si la orden no falla, o si falla con otro mensaje.
create or replace function pg_temp.niega(que text, orden text, dice text) returns void language plpgsql as $$
begin
  begin execute orden; exception when others then
    if sqlerrm like '%' || dice || '%' then return; end if;
    raise exception 'PRUEBA PAP1 · %: falla con «%»', que, sqlerrm;
  end;
  raise exception 'PRUEBA PAP1 · %: tenía que negarse', que;
end $$;

do $$
declare
  a uuid := 'da910000-0000-4000-8000-000000000001'; a2 uuid := 'da910000-0000-4000-8000-000000000002'; e uuid := 'da910000-0000-4000-8000-000000000003';
  enc uuid := 'da910000-0000-4000-8000-0000000000a1'; adm uuid := 'da910000-0000-4000-8000-0000000000a2'; ot uuid := 'da910000-0000-4000-8000-0000000000a3';
  emp uuid := 'da910000-0000-4000-8000-0000000000a4'; fuera uuid := 'da910000-0000-4000-8000-0000000000a5';
  p uuid := 'da910000-0000-4000-8000-0000000000b1'; srv uuid; lin uuid; u record; j jsonb; k int; ap uuid; pid uuid;
  mes text := to_char((now() at time zone 'Europe/Madrid')::date + interval '1 month', 'YYYY-MM'); pasado text := to_char((now() at time zone 'Europe/Madrid')::date - interval '1 month', 'YYYY-MM');
begin
  perform pg_temp.como(null);
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba PAP1', 'prueba-pap1'), (a2, 'Otra cuenta PAP1', 'prueba-pap1-otra');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Emisora de Prueba PAP1', 'self_employed');
  for u in select * from (values (enc, a, 'manager', 'Encargada PAP1'), (adm, a, 'admin', 'Administradora PAP1'), (ot, a, 'admin', 'Otra que aprueba PAP1'), (emp, a, 'worker', 'Empleada PAP1'), (fuera, a2, 'admin', 'De otra cuenta PAP1')) v(id, cta, rol, nombre) loop
    insert into auth.users (instance_id, id, aud, role, email) values ('00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.id || '@example.invalid');
    insert into public.user_profiles (user_id, account_id, role, active, display_name) values (u.id, u.cta, u.rol, true, u.nombre);
  end loop;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, e, 'pap1', 'Gestión inventada', 'fijo_mes') returning id into srv;
  insert into public.party (id, account_id, name, tax_id) values (p, a, 'Alfa Inventada SL', 'B00000091');
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, importe_propio) values (a, e, p, srv, 'manual', date '2026-01-01', 100) returning id into lin;

  -- 1 · Sin nadie que apruebe, no se puede pedir.
  perform pg_temp.como(enc::text);
  if (public.conta_cobro_quien_prepara(e, mes)->>'puedo_pedir')::boolean then raise exception 'PRUEBA PAP1 · 1: nadie aprueba y dice que se puede pedir'; end if;
  perform pg_temp.niega('1b', format('select public.conta_cobro_pedir(%L, %L, 1, 10000, null)', e, mes), 'No hay nadie más');
  perform pg_temp.como(null);
  insert into public.conta_cobro_aprobador (company_id, account_id, user_id) values (e, a, adm), (e, a, ot);

  -- 2 · Los cambios: la encargada cambia un precio; el servidor también, y ese no cuenta.
  perform pg_temp.como(enc::text);
  update public.conta_linea set importe_propio = 120 where id = lin;
  perform pg_temp.como(null);
  update public.conta_linea set importe_propio = 121 where id = lin;
  update public.conta_gestoria_cambio set cuando = now() - interval '1 hour' where account_id = a;
  perform pg_temp.como(enc::text);
  j := public.conta_cobro_quien_prepara(e, mes);
  if (j->>'n')::int <> 1 or (j->>'mios')::int <> 1 or j->'cambios'->0->>'quien' <> 'Encargada PAP1' or j->'cambios'->0->>'cliente' <> 'Alfa Inventada SL' or j->'cambios'->0->>'que' <> 'Precio de un servicio' or not (j->>'puedo_pedir')::boolean then
    raise exception 'PRUEBA PAP1 · 2: %', j; end if;

  -- 3 · Quién puede pedir, y qué se niega.
  perform pg_temp.niega('3 mes pasado', format('select public.conta_cobro_pedir(%L, %L, 1, 10000, null)', e, pasado), 'ya pasó');
  perform pg_temp.niega('3 sin nada', format('select public.conta_cobro_pedir(%L, %L, 0, 0, null)', e, mes), 'No hay nada que cobrar');
  perform pg_temp.como(emp::text);
  perform pg_temp.niega('3 empleada', format('select public.conta_cobro_pedir(%L, %L, 1, 10000, null)', e, mes), '');
  perform pg_temp.como(fuera::text);
  perform pg_temp.niega('3 otra cuenta', format('select public.conta_cobro_pedir(%L, %L, 1, 10000, null)', e, mes), 'Esa empresa no está');
  perform pg_temp.niega('3 otra cuenta lee', format('select public.conta_cobro_quien_prepara(%L, %L)', e, mes), 'Esa empresa no está');

  -- 4 · Se pide: avisa a las dos que aprueban y a nadie más. Pedirlo otra vez sustituye a la primera.
  perform pg_temp.como(enc::text);
  j := public.conta_cobro_pedir(e, mes, 1, 12100, 'Subida inventada');
  if j->>'frase' not like '%121,00 €%2 personas: Administradora PAP1, Otra que aprueba PAP1%' then raise exception 'PRUEBA PAP1 · 4: %', j; end if;
  select count(*) into k from public.conta_crm_aviso where account_id = a and texto like '%te pide que apruebes%Subida inventada%' and user_id in (adm, ot) and url like '%cuotas-del-mes?empresa=' || e || '&mes=' || mes;
  if k <> 2 or (select count(*) from public.conta_crm_aviso where account_id = a and texto like '%te pide%') <> 2 then raise exception 'PRUEBA PAP1 · 4b: % avisos', k; end if;
  perform public.conta_cobro_pedir(e, mes, 1, 12100, null);
  if (select count(*) from public.conta_cobro_peticion where company_id = e and estado = 'pendiente') <> 1 then raise exception 'PRUEBA PAP1 · 4c: más de una pendiente'; end if;
  pid := (public.conta_cobro_quien_prepara(e, mes)->'peticion'->>'id')::uuid;

  -- 5 · Devolver: solo quien aprueba y con motivo. Se avisa a quien la pidió, y la pantalla lo dice.
  perform pg_temp.niega('5 encargada devuelve', format('select public.conta_cobro_peticion_contestar(%L, ''devolver'', ''x'')', pid), 'permiso');
  perform pg_temp.como(adm::text);
  perform pg_temp.niega('5 sin motivo', format('select public.conta_cobro_peticion_contestar(%L, ''devolver'', '' '')', pid), 'qué hay que corregir');
  perform pg_temp.niega('5 retira otra', format('select public.conta_cobro_peticion_contestar(%L, ''retirar'', null)', pid), 'quien la hizo');
  perform public.conta_cobro_peticion_contestar(pid, 'devolver', 'Falta un cliente inventado');
  perform pg_temp.niega('5 dos veces', format('select public.conta_cobro_peticion_contestar(%L, ''devolver'', ''x'')', pid), 'ya está contestada');
  perform pg_temp.como(enc::text);
  j := public.conta_cobro_quien_prepara(e, mes);
  if j->>'peticion' is not null or j->'devuelta'->>'motivo' <> 'Falta un cliente inventado' then raise exception 'PRUEBA PAP1 · 5: %', j; end if;
  if not exists (select 1 from public.conta_crm_aviso where user_id = enc and texto like '%te devuelve%Falta un cliente inventado%') then raise exception 'PRUEBA PAP1 · 5b: no avisa'; end if;

  -- 6 · Se pide otra vez y se aprueba: la petición se cierra, se avisa y queda escrito que lo prepararon dos personas.
  perform public.conta_cobro_pedir(e, mes, 1, 12100, null);
  perform pg_temp.como(null);
  insert into public.conta_cuota_aprobacion (account_id, company_id, mes, aprobada_por, aprobada_por_name, clientes, huella, total_cent, n, n_cuotas)
    values (a, e, mes, adm, 'Administradora PAP1', '[]', '[]', 12100, 1, 1) returning id into ap;
  if not exists (select 1 from public.conta_cobro_aprobacion_quien where aprobacion_id = ap and cambios = 1 and propios = 0 and not misma_persona and peticion_id is not null) then raise exception 'PRUEBA PAP1 · 6'; end if;
  if exists (select 1 from public.conta_cobro_peticion where company_id = e and estado = 'pendiente') or not exists (select 1 from public.conta_crm_aviso where user_id = enc and texto like '%ha aprobado el cobro%') then raise exception 'PRUEBA PAP1 · 6b'; end if;
  update public.conta_cuota_aprobacion set aprobada_at = now() - interval '30 minutes', estado = 'sustituida' where id = ap;

  -- 7 · La misma persona cambia y aprueba: no se impide, y queda escrito. Lo ya aprobado antes no vuelve a contar.
  perform pg_temp.como(adm::text);
  update public.conta_linea set importe_propio = 130 where id = lin;
  update public.conta_gestoria_cambio set cuando = now() - interval '10 minutes' where account_id = a and quien = adm;
  j := public.conta_cobro_quien_prepara(e, mes);
  if (j->>'n')::int <> 1 or (j->>'mios')::int <> 1 then raise exception 'PRUEBA PAP1 · 7: %', j; end if;
  perform pg_temp.como(null);
  insert into public.conta_cuota_aprobacion (account_id, company_id, mes, aprobada_por, aprobada_por_name, clientes, huella, total_cent, n, n_cuotas)
    values (a, e, mes, adm, 'Administradora PAP1', '[]', '[]', 13000, 1, 1) returning id into ap;
  perform pg_temp.como(adm::text);
  j := public.conta_cobro_quien_prepara(e, mes);
  if not (j->'aprobada'->>'misma_persona')::boolean then raise exception 'PRUEBA PAP1 · 7b: %', j; end if;

  -- 8 · Si apuntarlo falla, la aprobación se guarda igual.
  perform pg_temp.como(null);
  update public.conta_cuota_aprobacion set estado = 'sustituida' where id = ap;
  alter table public.conta_cobro_aprobacion_quien add constraint pap1_rompe check (cambios < 0) not valid;
  insert into public.conta_cuota_aprobacion (account_id, company_id, mes, aprobada_por, aprobada_por_name, clientes, huella, total_cent, n, n_cuotas)
    values (a, e, mes, adm, 'Administradora PAP1', '[]', '[]', 13000, 1, 1) returning id into ap;
  if not exists (select 1 from public.conta_cuota_aprobacion where id = ap) or exists (select 1 from public.conta_cobro_aprobacion_quien where aprobacion_id = ap) then raise exception 'PRUEBA PAP1 · 8'; end if;
  raise notice 'PRUEBA PAP1 · TODO BIEN';
end $$;

-- 9 · Nadie lee ni escribe las tablas sin pasar por las funciones.
do $$ begin
  if has_table_privilege('authenticated', 'public.conta_cobro_peticion', 'select, insert, update, delete') or has_table_privilege('anon', 'public.conta_cobro_aprobacion_quien', 'select')
     or has_function_privilege('anon', 'public.conta_cobro_pedir(uuid,text,integer,bigint,text)', 'execute') then raise exception 'PRUEBA PAP1 · 9: permisos de más'; end if;
end $$;
rollback;
