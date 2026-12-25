-- supabase/staging/sql/20261225_em4x7z_fx26_qbo_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261225T1130 (FX26, un nombre fiscal de QBO). Todo en una transacción con ROLLBACK. Staging no tiene a QBO: la tanda
-- para por su guarda sin tocar nada. Aquí se comprueba que existe lo que toca (public.customer_fiscal y public.conta_cliente_dato_cambio), y que partir el
-- nombre (conta_nombre_fiscal_partir) quita solo lo que va entre paréntesis.
-- sin usuario: solo comprueba la estructura como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA fx26: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public'
       and (table_name, column_name) in (('customer_fiscal', 'legal_name'), ('conta_cliente_dato_cambio', 'valor_antes'), ('conta_cliente_dato_cambio', 'lote'), ('conta_cliente_dato_cambio', 'hecho_por_nombre'))) <> 4 then
    raise exception 'PRUEBA fx26: falta alguna columna.';
  end if;
  if public.conta_nombre_fiscal_partir('EMPRESA INVENTADA SL (PERSONA INVENTADA)') ->> 'nombre' is distinct from 'EMPRESA INVENTADA SL' then
    raise exception 'PRUEBA fx26: partir el nombre no da lo esperado.';
  end if;
  raise notice 'PRUEBA fx26: bien.';
end $$;
rollback;
