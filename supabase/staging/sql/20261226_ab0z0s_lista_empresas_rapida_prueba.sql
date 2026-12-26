-- supabase/staging/sql/20261226_ab0z0s_lista_empresas_rapida_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 20261226T1900_ab0z0s_lista_empresas_rapida, entera en una transacción con ROLLBACK.
-- Con la función nueva puesta, la lista tiene que dar LO MISMO que la vieja (regla 31): se pone la vieja (respaldo), se lee, se pone la
-- nueva y se compara. En la semilla P01 (despacho …a0, administradora …a1).
\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id = '00000000-0000-0000-0000-000000000001' and name = 'Folvy Interno')
     and exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710') then
    raise exception 'PRUEBA TIEMPOS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if strpos(pg_get_functiondef('public.conta_seleccion_empresas_de(uuid)'::regprocedure), 'v_mis') = 0 then
    raise exception 'PRUEBA TIEMPOS · 0: falta la 1900 delante.';
  end if;
end $$;

do $$
declare u uuid; nuevo jsonb; viejo jsonb;
begin
  select user_id into u from public.user_profiles where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and active limit 1;
  if u is null then raise exception 'PRUEBA TIEMPOS · 1: la asesoría de la semilla P01 no tiene a nadie.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  nuevo := public.conta_seleccion_empresas_de(null);
  perform public._restaurar_funcion('public.conta_seleccion_empresas_de(uuid)', '20261226T1900_ab0z0s_lista_empresas_rapida');
  viejo := public.conta_seleccion_empresas_de(null);
  if nuevo is distinct from viejo then raise exception 'PRUEBA TIEMPOS · 2: la lista nueva no da lo mismo que la vieja.'; end if;
  if jsonb_typeof(nuevo->'cuentas_en_despacho') <> 'array' then raise exception 'PRUEBA TIEMPOS · 3: falta cuentas_en_despacho.'; end if;
  raise notice 'PRUEBA TIEMPOS: ok (% filas)', jsonb_array_length(nuevo->'empresas');
end $$;
rollback;
