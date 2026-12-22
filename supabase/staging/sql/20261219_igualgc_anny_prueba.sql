-- supabase/staging/sql/20261219_igualgc_anny_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261219T2305 (Anny, enero igual que GoCardless). Todo en una transacción con ROLLBACK.
-- Staging no tiene a Anny: la tanda para por su guarda sin tocar nada. Aquí se comprueba que lo que toca existe —public.conta_linea,
-- public.conta_servicio (con sin_retencion), public.conta_gc_suscripcion, public.customer_fiscal, public.withholding_rate— y conta_linea_al_mes,
-- y que el respaldo no lo puede leer «anon» ni «authenticated».
begin;
do $$
declare v_t text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA igualgc: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  foreach v_t in array array['conta_linea', 'conta_servicio', 'conta_gc_suscripcion', 'customer_fiscal', 'withholding_rate'] loop
    if to_regclass('public.' || v_t) is null then raise exception 'PRUEBA igualgc: falta la tabla public.%.', v_t; end if;
  end loop;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_servicio' and column_name = 'sin_retencion') then
    raise exception 'PRUEBA igualgc: falta conta_servicio.sin_retencion.';
  end if;
  if to_regprocedure('public.conta_linea_al_mes(uuid,date)') is null then raise exception 'PRUEBA igualgc: falta conta_linea_al_mes.'; end if;
  if to_regclass('public.conta_igualgc_respaldo') is not null and (has_table_privilege('anon', 'public.conta_igualgc_respaldo', 'select')
       or has_table_privilege('authenticated', 'public.conta_igualgc_respaldo', 'select')) then
    raise exception 'PRUEBA igualgc: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA igualgc: bien.';
end $$;
rollback;
