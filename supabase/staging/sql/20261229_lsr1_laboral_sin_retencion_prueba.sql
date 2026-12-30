-- supabase/staging/sql/20261229_lsr1_laboral_sin_retencion_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261229T1045 (LSR1, gestión laboral sin retención en 15 cuotas de Anny). Todo en una transacción con ROLLBACK.
-- Staging no tiene esa empresa: la tanda para por su guarda sin tocar nada. Aquí se comprueba que lo que toca existe —public.conta_linea y
-- public.conta_servicio, con sus columnas—, las funciones con que se comprueba, y que el respaldo no lo puede leer «anon» ni «authenticated».
-- sin usuario: solo comprueba la estructura y los permisos del respaldo como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_c record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA lsr1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  for v_c in select * from (values
      ('conta_linea', 'servicio_id'), ('conta_linea', 'importe_propio'), ('conta_linea', 'suscripcion_gc_id'), ('conta_linea', 'updated_by_name'),
      ('conta_servicio', 'clave'), ('conta_servicio', 'forma'), ('conta_servicio', 'activo'), ('conta_servicio', 'incluye'), ('conta_servicio', 'sin_retencion'),
      ('conta_servicio', 'actividad_id'), ('conta_gc_suscripcion', 'importe'), ('conta_linea_precio_mes', 'quitado_at')) x (t, c) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_c.t and column_name = v_c.c) then
      raise exception 'PRUEBA lsr1: falta %.%.', v_c.t, v_c.c;
    end if;
  end loop;
  if to_regprocedure('public._conta_gc_cargo_esperado(uuid,date)') is null then raise exception 'PRUEBA lsr1: falta _conta_gc_cargo_esperado.'; end if;
  if to_regclass('public.conta_lsr1_respaldo') is not null and (has_table_privilege('anon', 'public.conta_lsr1_respaldo', 'select')
       or has_table_privilege('authenticated', 'public.conta_lsr1_respaldo', 'select')) then
    raise exception 'PRUEBA lsr1: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA lsr1: bien.';
end $$;
rollback;
