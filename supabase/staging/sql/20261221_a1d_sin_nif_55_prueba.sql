-- supabase/staging/sql/20261221_a1d_sin_nif_55_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261221T1400 (A1d, marca sin N.I.F. de la recibida 55 de 2025 de Anny). Todo en una transacción con
-- ROLLBACK. Staging no tiene a Anny: la tanda para por su guarda sin tocar nada. Aquí se comprueba que la tabla existe.
begin;
do $$
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A1d: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_estimacion_erp10_tipo') is null then raise exception 'PRUEBA A1d: falta conta_estimacion_erp10_tipo.'; end if;
  raise notice 'PRUEBA A1d: bien.';
end $$;
rollback;
