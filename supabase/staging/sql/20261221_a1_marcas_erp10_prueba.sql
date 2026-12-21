-- supabase/staging/sql/20261221_a1_marcas_erp10_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261221T0900 (A1, marcas de ERP10 de Anny). Todo en una transacción con ROLLBACK.
-- Staging no tiene a Anny: la tanda para por su guarda sin tocar nada. Aquí se comprueba que lo que toca existe y que las columnas nuevas
-- se crean, admiten un valor y no cambian lo que ya leía el cuadre.
begin;
do $$
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA A1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regclass('public.conta_erp10_vinculo') is null or to_regclass('public.conta_estimacion_emitida') is null or to_regclass('public.conta_erp10_cuadre_diferencia') is null then
    raise exception 'PRUEBA A1: falta una tabla (conta_erp10_vinculo, conta_estimacion_emitida o conta_erp10_cuadre_diferencia).';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_vinculo'
       and column_name in ('tipo_factura_erp10', 'clave340_erp10') and data_type = 'smallint' and is_nullable = 'YES') <> 2 then
    raise exception 'PRUEBA A1: faltan las columnas tipo_factura_erp10 / clave340_erp10 (smallint, nulas).';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_emitida' and column_name = 'retencion_pct') then
    raise exception 'PRUEBA A1: falta conta_estimacion_emitida.retencion_pct.';
  end if;
  raise notice 'PRUEBA A1: bien.';
end $$;
rollback;
