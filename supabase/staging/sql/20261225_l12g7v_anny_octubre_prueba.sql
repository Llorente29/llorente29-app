-- supabase/staging/sql/20261225_l12g7v_anny_octubre_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261225T1200 (las compras de octubre de Anny suben a Cegid). Todo en una transacción con ROLLBACK. Staging no
-- tiene a Anny: la tanda para por su guarda sin tocar nada. Aquí se comprueba que existe lo que lee y toca: public.conta_erp10_salida_empresa y
-- las demás tablas de la guarda.
-- sin usuario: solo comprueba la estructura como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_c record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA anny_octubre: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  for v_c in select * from (values
      ('conta_erp10_salida_empresa', 'desde'), ('conta_erp10_salida_empresa', 'recibidas_solas'), ('conta_erp10_salida_empresa', 'encendida'),
      ('conta_erp10_salida_empresa', 'cambiado_por_nombre'), ('customer_invoice', 'issue_date'), ('journal_entry', 'entry_date'),
      ('supplier_invoice', 'source'), ('supplier_invoice', 'import_run_id'), ('supplier_invoice', 'discarded_at'), ('conta_doc4t_respaldo', 'clave')) x (t, c) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_c.t and column_name = v_c.c) then
      raise exception 'PRUEBA anny_octubre: falta %.%.', v_c.t, v_c.c;
    end if;
  end loop;
  raise notice 'PRUEBA anny_octubre: bien.';
end $$;
rollback;
