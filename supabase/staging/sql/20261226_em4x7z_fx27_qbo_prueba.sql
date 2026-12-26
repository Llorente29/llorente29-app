-- supabase/staging/sql/20261226_em4x7z_fx27_qbo_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261226T0800 (FX27, el concepto de una cuota de QBO). Todo en una transacción con ROLLBACK. Staging no tiene a QBO: la
-- tanda para por su guarda sin tocar nada. Aquí se comprueba que existe lo que toca, public.conta_cegid_concepto_elegido, y lo que lee.
-- sin usuario: solo comprueba la estructura como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA fx27: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if (select count(*) from information_schema.columns where table_schema = 'public'
       and (table_name, column_name) in (('conta_cegid_concepto_elegido', 'que'), ('conta_cegid_concepto_elegido', 'gc_id'), ('conta_cegid_concepto_elegido', 'concepto'), ('conta_cegid_concepto_elegido', 'quien'),
                                         ('conta_gc_suscripcion', 'nombre'), ('conta_gc_suscripcion', 'estado'), ('conta_gc_suscripcion', 'proximo_cobro_importe'))) <> 7 then
    raise exception 'PRUEBA fx27: falta alguna columna.';
  end if;
  raise notice 'PRUEBA fx27: bien.';
end $$;
rollback;
