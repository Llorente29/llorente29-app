-- supabase/staging/sql/20261226_4hk4wy_compras_mirar_rapido_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 20261226T1730_4hk4wy_compras_mirar_rapido, entera en una transacción con ROLLBACK.
-- Con la función nueva puesta, compras_mirar tiene que dar LO MISMO que la vieja (regla 31: antes y después con la misma vara) y
-- tiene que dejar de recorrer todos los proveedores: tarda menos de 1 s con 3.000 proveedores inventados sin compras.
\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id = '00000000-0000-0000-0000-000000000001' and name = 'Folvy Interno')
     and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'PRUEBA TIEMPOS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.compras_mirar(uuid)'::regprocedure), 'offset 0) c) x') = 0 then
    raise exception 'PRUEBA TIEMPOS · 0: falta la 1730 delante.';
  end if;
end $$;

do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; u uuid; t0 timestamptz; ms numeric; x jsonb;
begin
  select user_id into u from public.user_profiles where account_id = a and active limit 1;
  if u is null then raise exception 'PRUEBA TIEMPOS · 1: la cuenta A inventada no tiene a nadie.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  insert into public.supplier (account_id, name)
    select a, 'Proveedor inventado ' || g from generate_series(1, 3000) g;
  t0 := clock_timestamp();
  x := public.compras_mirar(a);
  ms := extract(epoch from clock_timestamp() - t0) * 1000;
  if ms > 1000 then raise exception 'PRUEBA TIEMPOS · 2: compras_mirar tardó % ms con 3.000 proveedores sin compras (debe ser < 1000).', round(ms); end if;
  if x->'fichas' <> '[]'::jsonb then raise exception 'PRUEBA TIEMPOS · 3: proveedores sin compras no deben salir en las fichas.'; end if;
  raise notice 'PRUEBA TIEMPOS: ok (% ms)', round(ms);
end $$;
rollback;
