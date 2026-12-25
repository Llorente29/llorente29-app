-- supabase/staging/sql/20261225_txc1_textos_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261225T1100 (TXC1, un solo nombre por servicio en las cuotas de QBO y Anny). Todo en una transacción con
-- ROLLBACK. Staging no tiene esas empresas: la tanda para por su guarda sin tocar nada. Aquí se comprueba que lo que toca existe
-- —public.conta_linea, public.conta_tarifa y public.conta_servicio, con sus columnas— y las dos funciones con que se comprueba
-- (conta_linea_al_mes y _conta_gc_cargo_esperado), y que el respaldo no lo puede leer «anon» ni «authenticated».
-- sin usuario: solo comprueba la estructura y los permisos del respaldo como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_c record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA txc1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  for v_c in select * from (values
      ('conta_linea', 'servicio_id'), ('conta_linea', 'detalle'), ('conta_linea', 'empleado_nombre'), ('conta_linea', 'importe_propio'), ('conta_linea', 'updated_by_name'),
      ('conta_tarifa', 'servicio_id'), ('conta_tarifa', 'party_id'), ('conta_servicio', 'nombre'), ('conta_servicio', 'clave'), ('conta_servicio', 'forma'),
      ('conta_servicio', 'sin_retencion')) x (t, c) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_c.t and column_name = v_c.c) then
      raise exception 'PRUEBA txc1: falta %.%.', v_c.t, v_c.c;
    end if;
  end loop;
  if to_regprocedure('public.conta_linea_al_mes(uuid,date)') is null then raise exception 'PRUEBA txc1: falta conta_linea_al_mes.'; end if;
  if to_regprocedure('public._conta_gc_cargo_esperado(uuid,date)') is null then raise exception 'PRUEBA txc1: falta _conta_gc_cargo_esperado.'; end if;
  if to_regclass('public.conta_txc1_respaldo') is not null and (has_table_privilege('anon', 'public.conta_txc1_respaldo', 'select')
       or has_table_privilege('authenticated', 'public.conta_txc1_respaldo', 'select')) then
    raise exception 'PRUEBA txc1: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA txc1: bien.';
end $$;
rollback;
