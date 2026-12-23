-- supabase/staging/sql/20261223_wdpn13_cn5e_noche_mala_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261223T1700_wdpn13_cn5e_noche_mala (CN5e · el cuadre aguanta una noche mala de ERP10), con \i
-- dentro de la transacción y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. Una sociedad con 11 intentos sigue por cuadrar; con 12, no; la que ya cuadró, tampoco.
--   2. No se reserva si la última vuelta de esta noche acaba de caer; a los 3 minutos, sí; y dos a la vez, no.
--   3. De 03:00 a 06:50 de Madrid y con alguna por cuadrar, el cuadre está en marcha; fuera de esa hora, no.
--   4. Mientras está en marcha no se reclama ningún PDF, ni se toca su cola; cuando acaba, sí.
--   5. Lo nuevo es solo del servicio, y la vuelta atrás deja las tres funciones como estaban.
-- sin usuario: las funciones son solo del servicio, y el punto 5 comprueba que authenticated no puede ejecutar la nueva.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN5e: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
-- Las tres, como están antes (si ya se aplicó, las de su respaldo).
create temp table cn5e_antes as
  select t.f, coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261223T1700_wdpn13_cn5e_noche_mala' and r.firma = t.f), md5(pg_get_functiondef(t.f::regprocedure))) as huella
    from (values ('public.conta_erp10_cuadre_sociedades_pendientes(date)'), ('public.conta_erp10_cuadre_sociedad_reservar(uuid)'), ('public.conta_estimacion_erp10_pdf_reclamar(integer)')) t(f);
\i supabase/migrations/20261223T1700_wdpn13_cn5e_noche_mala.sql
\i supabase/migrations/20261223T1700_wdpn13_cn5e_noche_mala.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  n constant date := (now() at time zone 'Europe/Madrid')::date; k integer; v jsonb; q integer;
begin
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  values (emp, a, true, '99901', 8, '2026-11-01', 'prueba CN5e') on conflict (company_id) do update set encendida = true, codigo_erp10 = excluded.codigo_erp10;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id = emp;
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo) values (emp, a, 'plan_general') on conflict (company_id) do update set modo = 'plan_general';
  -- Una sociedad que emite desde Sumied: con una factura suya.
  insert into public.party (id, account_id, name, tax_id) values ('c5e00000-0000-4000-8000-0000000000b1', a, 'Cliente de Prueba CN5e, S.L.', 'CN5E00000');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer, base, tax, total)
  values ('c5e00000-0000-4000-8000-0000000000c1', a, emp, 'emitida', 'factura', 'automatica', 'CN5E', 2026, 1, 'CN5E/1', '2026-12-04', 'c5e00000-0000-4000-8000-0000000000b1', '{"nif": " "}', 100, 21, 121);
  delete from public.conta_erp10_cuadre where company_id = emp;
  delete from public.conta_erp10_cuadre_reserva where company_id = emp;

  -- 1 · Los intentos
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, estado, ejercicios, niveles, recuentos, motivo, intento, empezado_en, terminado_en)
  values (a, emp, n, 'noche', 'no_se_pudo', '{2026}', '{1}', '{}', 'Prueba CN5e', 11, now() - interval '40 minutes', now() - interval '38 minutes');
  select count(*), max(intentos) into k, q from public.conta_erp10_cuadre_sociedades_pendientes(n) where company_id = emp;
  if k <> 1 or q <> 11 then raise exception 'PRUEBA CN5e · 1: con 11 intentos sigue por cuadrar: % %', k, q; end if;
  update public.conta_erp10_cuadre set intento = 12 where company_id = emp;
  if exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes(n) where company_id = emp) then raise exception 'PRUEBA CN5e · 1: con 12 ya no.'; end if;
  update public.conta_erp10_cuadre set intento = 1, estado = 'cuadra' where company_id = emp;
  if exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes(n) where company_id = emp) then raise exception 'PRUEBA CN5e · 1: la que ya cuadró, tampoco.'; end if;
  raise notice 'PRUEBA CN5e · 1 OK';

  -- 2 · La reserva
  update public.conta_erp10_cuadre set estado = 'no_se_pudo', intento = 2, terminado_en = now() - interval '1 minute' where company_id = emp;
  if public.conta_erp10_cuadre_sociedad_reservar(emp) is not null then raise exception 'PRUEBA CN5e · 2: acaba de caer: no se reserva.'; end if;
  if exists (select 1 from public.conta_erp10_cuadre_reserva where company_id = emp) then raise exception 'PRUEBA CN5e · 2: y no deja reserva puesta.'; end if;
  update public.conta_erp10_cuadre set terminado_en = now() - interval '4 minutes' where company_id = emp;
  v := public.conta_erp10_cuadre_sociedad_reservar(emp);
  if v ->> 'company_id' is distinct from emp::text or v ->> 'noche' is distinct from n::text then raise exception 'PRUEBA CN5e · 2: a los 4 minutos, sí: %', v; end if;
  if public.conta_erp10_cuadre_sociedad_reservar(emp) is not null then raise exception 'PRUEBA CN5e · 2: dos a la vez, no.'; end if;
  raise notice 'PRUEBA CN5e · 2 OK';

  -- 3 · La hora del cuadre (el 11/12/2026, sin pasada: por cuadrar)
  if not public.conta_erp10_cuadre_en_marcha('2026-12-11 03:00 Europe/Madrid') or not public.conta_erp10_cuadre_en_marcha('2026-12-11 06:49 Europe/Madrid') then
    raise exception 'PRUEBA CN5e · 3: de 03:00 a 06:50, con una por cuadrar, está en marcha.'; end if;
  if public.conta_erp10_cuadre_en_marcha('2026-12-11 02:59 Europe/Madrid') or public.conta_erp10_cuadre_en_marcha('2026-12-11 06:50 Europe/Madrid') or public.conta_erp10_cuadre_en_marcha('2026-12-11 12:00 Europe/Madrid') then
    raise exception 'PRUEBA CN5e · 3: fuera de esa hora, no.'; end if;
  raise notice 'PRUEBA CN5e · 3 OK';
end $$;

-- 4 · Los PDF esperan (la hora no se puede mover: se cambia la respuesta de «en marcha», dentro de la transacción)
create or replace function public.conta_erp10_cuadre_en_marcha(p_ahora timestamptz default now()) returns boolean language sql stable security definer set search_path = public as 'select true';
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; k integer;
begin
  update public.conta_estimacion_erp10_pdf set siguiente_intento = now() + interval '1 day' where estado = 'pendiente';
  insert into public.conta_estimacion_erp10_pdf (account_id, company_id, libro, ejercicio, actividad, numero, documento_id, siguiente_intento)
  values (a, emp, 'emitida', 2026, 1, 999995, gen_random_uuid(), now() - interval '1 minute');
  select count(*) into k from public.conta_estimacion_erp10_pdf_reclamar(50);
  if k <> 0 or not exists (select 1 from public.conta_estimacion_erp10_pdf where numero = 999995 and company_id = emp and siguiente_intento < now()) then
    raise exception 'PRUEBA CN5e · 4: con el cuadre en marcha no se reclama ni se toca nada: %', k; end if;
end $$;
create or replace function public.conta_erp10_cuadre_en_marcha(p_ahora timestamptz default now()) returns boolean language sql stable security definer set search_path = public as 'select false';
do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
begin
  if not exists (select 1 from public.conta_estimacion_erp10_pdf_reclamar(50) r where r.numero = 999995 and r.company_id = emp) then raise exception 'PRUEBA CN5e · 4: al acabar el cuadre, se reclama.'; end if;
  raise notice 'PRUEBA CN5e · 4 OK';
end $$;

-- 5 · Permisos y vuelta atrás
do $$ begin
  if has_function_privilege('anon', 'public.conta_erp10_cuadre_en_marcha(timestamptz)', 'execute') or has_function_privilege('authenticated', 'public.conta_erp10_cuadre_en_marcha(timestamptz)', 'execute')
     or not has_function_privilege('service_role', 'public.conta_erp10_cuadre_en_marcha(timestamptz)', 'execute') then raise exception 'PRUEBA CN5e · 5: solo del servicio.'; end if;
end $$;
\i supabase/vuelta-atras/20261223T1700_wdpn13_cn5e_noche_mala.down.sql
do $$ begin
  if exists (select 1 from cn5e_antes t where md5(pg_get_functiondef(t.f::regprocedure)) is distinct from t.huella) then raise exception 'PRUEBA CN5e · 5: la vuelta atrás tiene que dejar las tres como estaban.'; end if;
  if to_regprocedure('public.conta_erp10_cuadre_en_marcha(timestamptz)') is not null then raise exception 'PRUEBA CN5e · 5: y quitar la nueva.'; end if;
  raise notice 'PRUEBA CN5e: comprobaciones en verde';
end $$;
rollback;
