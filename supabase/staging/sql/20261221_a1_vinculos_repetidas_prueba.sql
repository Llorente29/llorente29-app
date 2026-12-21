-- supabase/staging/sql/20261221_a1_vinculos_repetidas_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261221T1300 (A1b, vínculos de las recibidas repetidas de Anny). Todo en una transacción con ROLLBACK.
-- Staging no tiene a Anny: la tanda para por su guarda sin tocar nada. Aquí se comprueba que lo que toca existe.
begin;
do $$
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A1b: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_erp10_vinculo') is null or to_regclass('public.conta_estimacion_erp10') is null then
    raise exception 'PRUEBA A1b: falta una tabla (conta_erp10_vinculo o conta_estimacion_erp10).';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_vinculo'
       and column_name in ('numero', 'ejercicio', 'actividad', 'doc_id', 'origen', 'cambiado_en')) <> 6 then
    raise exception 'PRUEBA A1b: faltan columnas de conta_erp10_vinculo.';
  end if;
  raise notice 'PRUEBA A1b: bien.';
end $$;
rollback;
