-- supabase/staging/sql/20261229_7methj_vex2_cuadre_de_una_sociedad_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261229T0830_7methj_vex2_cuadre_de_una_sociedad (VEX2), con \i dentro de la transacción y ROLLBACK: staging
-- no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. El turno: la que lleva más sin cuadrar va antes que una recién entrada; la que está a medias, delante de las dos.
--   2. Pedir una: va la primera aunque hoy ya se cuadrara, se olvida lo leído a medias y, cuadrada, sale de la cola.
--   3. Un pedido de hace más de 45 minutos no cuenta; la que cae después de pedirla espera como las demás.
--   4. No se pide la que se está leyendo, ni una que no va en esta cola. Permisos, y la vuelta atrás.

-- sin usuario: las dos funciones son solo del servicio; sus permisos se miran en el punto 4.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA VEX2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
create temp table vex2_antes as
  select coalesce((select r.huella from public.funcion_respaldo r where r.migracion = '20261229T0830_7methj_vex2_cuadre_de_una_sociedad' and r.firma = 'public.conta_erp10_cuadre_traidas_pendientes(date)'),
                  md5(pg_get_functiondef('public.conta_erp10_cuadre_traidas_pendientes(date)'::regprocedure))) as huella;
\i supabase/migrations/20261229T0830_7methj_vex2_cuadre_de_una_sociedad.sql
\i supabase/migrations/20261229T0830_7methj_vex2_cuadre_de_una_sociedad.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  -- Tres sociedades inventadas, traídas de ERP10: dos de hace un mes y una que entró ayer.
  x constant uuid := 'd7000000-0000-4000-8000-0000000000a1'; y constant uuid := 'd7000000-0000-4000-8000-0000000000a2'; z constant uuid := 'd7000000-0000-4000-8000-0000000000a3';
  n constant date := (now() at time zone 'Europe/Madrid')::date; v uuid[]; i integer;
begin
  update public.conta_erp10_salida_empresa set encendida = false, es_pruebas = true;
  delete from public.conta_erp10_cuadre_reserva;
  insert into public.company (id, account_id, legal_name, trade_name, created_at)
  values (x, a, 'Sociedad Inventada Cuatro, S.L.', 'Inventada Cuatro', now() - interval '30 days'), (y, a, 'Sociedad Inventada Cinco, S.L.', 'Inventada Cinco', now() - interval '30 days'),
         (z, a, 'Sociedad Inventada Seis, S.L.', 'Inventada Seis', now() - interval '1 day');
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  select u.c, a, false, u.k, 8, date '2026-10-01', 'prueba VEX2' from (values (x, '99921'), (y, '99922'), (z, '99923')) u(c, k)
  on conflict (company_id) do update set codigo_erp10 = excluded.codigo_erp10, encendida = false;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id in (x, y, z);
  insert into public.conta_alta_sociedad (account_id, codigo, orden, inicio, ejercicios, ok_por, ok_por_nombre, ok_texto, company_id, estado, paso)
  select a, u.k, u.o, date '2026-10-01', '{2025,2026}', 'c0e20000-0000-4000-8000-0000000000e1', 'prueba VEX2', 'Prueba VEX2: adelante con estas.', u.c, 'dentro', 'hecho'
    from (values (x, '99921', 1), (y, '99922', 2), (z, '99923', 3)) u(c, k, o);
  delete from public.conta_erp10_cuadre where company_id in (x, y, z);

  -- 1 · El turno
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, estado, ejercicios, niveles, recuentos, intento, empezado_en, terminado_en)
  values (a, x, n - 2, 'noche', 'cuadra', '{2025,2026}', '{1}', '{}', 1, now() - interval '2 days', now() - interval '2 days'),
         (a, y, n - 3, 'noche', 'cuadra', '{2025,2026}', '{1}', '{}', 1, now() - interval '3 days', now() - interval '3 days');
  select array_agg(company_id) into v from (select * from public.conta_erp10_cuadre_traidas_pendientes(n)) q;
  if v is distinct from array[y, x, z] then raise exception 'PRUEBA VEX2 · 1: la que lleva más sin cuadrar, y la recién entrada la última: %', v; end if;
  perform public.conta_erp10_cuadre_sociedad_mes_guardar(z, 'noche', n, '{"desde": "2026-01-01", "hasta": "2026-12-31", "leidoEn": "2026-12-29T00:01:00Z"}');
  select array_agg(company_id) into v from (select * from public.conta_erp10_cuadre_traidas_pendientes(n)) q;
  if v is distinct from array[z, y, x] then raise exception 'PRUEBA VEX2 · 1: la que está a medias se acaba antes: %', v; end if;
  raise notice 'PRUEBA VEX2 · 1 OK';

  -- 2 · Pedir una que hoy ya se cuadró
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, estado, ejercicios, niveles, recuentos, intento, empezado_en, terminado_en)
  values (a, x, n, 'noche', 'no_cuadra', '{2026}', '{1}', '{}', 2, now() - interval '6 minutes', now() - interval '5 minutes');
  if exists (select 1 from public.conta_erp10_cuadre_traidas_pendientes(n) where company_id = x) then raise exception 'PRUEBA VEX2 · 2: sin pedirla, la que ya se cuadró no vuelve.'; end if;
  perform public.conta_erp10_cuadre_sociedad_mes_guardar(x, 'noche', n, '{"desde": "2026-01-01", "hasta": "2026-12-31", "leidoEn": "2026-12-29T00:01:00Z"}');
  if not public.conta_erp10_cuadre_pedir(x) then raise exception 'PRUEBA VEX2 · 2: se puede pedir.'; end if;
  if exists (select 1 from public.conta_erp10_cuadre_sociedad_mes where company_id = x) then raise exception 'PRUEBA VEX2 · 2: lo leído a medias se olvida.'; end if;
  select array_agg(company_id) into v from (select * from public.conta_erp10_cuadre_traidas_pendientes(n)) q;
  if v is distinct from array[x, z, y] then raise exception 'PRUEBA VEX2 · 2: la pedida, la primera: %', v; end if;
  update public.conta_erp10_cuadre set terminado_en = clock_timestamp() where company_id = x and noche = n;
  select array_agg(company_id) into v from (select * from public.conta_erp10_cuadre_traidas_pendientes(n)) q;
  if v is distinct from array[z, y] then raise exception 'PRUEBA VEX2 · 2: ya cuadrada, sale de la cola: %', v; end if;
  raise notice 'PRUEBA VEX2 · 2 OK';

  -- 3 · El pedido caduca, y la que cae después de pedirla espera
  update public.conta_erp10_cuadre set terminado_en = now() - interval '2 hours' where company_id = x and noche = n;
  update public.conta_erp10_cuadre_pedido set pedido_en = now() - interval '46 minutes' where company_id = x;
  if exists (select 1 from public.conta_erp10_cuadre_traidas_pendientes(n) where company_id = x) then raise exception 'PRUEBA VEX2 · 3: a los 45 minutos el pedido no cuenta.'; end if;
  perform public.conta_erp10_cuadre_pedir(x);
  update public.conta_erp10_cuadre set estado = 'no_se_pudo', motivo = 'Prueba VEX2', terminado_en = clock_timestamp() where company_id = x and noche = n;
  if exists (select 1 from public.conta_erp10_cuadre_traidas_pendientes(n) where company_id = x) then raise exception 'PRUEBA VEX2 · 3: la que acaba de caer espera 20 minutos.'; end if;
  raise notice 'PRUEBA VEX2 · 3 OK';

  -- 4 · Lo que no se puede pedir
  if public.conta_erp10_cuadre_sociedad_reservar(y) is null then raise exception 'PRUEBA VEX2 · 4: se tenía que poder reservar.'; end if;
  if public.conta_erp10_cuadre_pedir(y) then raise exception 'PRUEBA VEX2 · 4: la que se está leyendo, no.'; end if;
  perform public.conta_erp10_cuadre_liberar(y);
  begin
    perform public.conta_erp10_cuadre_pedir(emp); i := 1;
  exception when invalid_parameter_value then i := 0; end;
  if i = 1 then raise exception 'PRUEBA VEX2 · 4: la que no va en esta cola, no.'; end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.conta_erp10_cuadre_pedir(uuid)', 'public.conta_erp10_cuadre_traidas_pendientes(date)'] loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') or not has_function_privilege('service_role', f, 'execute') then raise exception 'PRUEBA VEX2 · 4: % es solo del servicio.', f; end if;
  end loop;
  if has_table_privilege('anon', 'public.conta_erp10_cuadre_pedido', 'select') or has_table_privilege('authenticated', 'public.conta_erp10_cuadre_pedido', 'select') then raise exception 'PRUEBA VEX2 · 4: el pedido es solo del servicio.'; end if;
end $$;
\i supabase/vuelta-atras/20261229T0830_7methj_vex2_cuadre_de_una_sociedad.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_erp10_cuadre_traidas_pendientes(date)'::regprocedure)) is distinct from (select huella from vex2_antes) then raise exception 'PRUEBA VEX2 · 4: la vuelta atrás tiene que dejar la cola como estaba.'; end if;
  if to_regprocedure('public.conta_erp10_cuadre_pedir(uuid)') is not null or to_regclass('public.conta_erp10_cuadre_pedido') is not null then raise exception 'PRUEBA VEX2 · 4: y quitar lo nuevo.'; end if;
  raise notice 'PRUEBA VEX2: comprobaciones en verde';
end $$;
rollback;
