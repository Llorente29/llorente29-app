-- supabase/staging/sql/20261221_qf3_qbo_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261221T2015 (QF3, QBO enero igual que GoCardless). Todo en una transacción con ROLLBACK.
-- Staging no tiene a QBO: la tanda para por su guarda sin tocar nada. Aquí se comprueba que lo que toca existe —public.conta_linea (con
-- importe_propio, hasta, empleado_nombre, suscripcion_gc_id), public.conta_gc_suscripcion (con intervalo), public.conta_gc_cliente y
-- public.conta_servicio— y conta_linea_al_mes, y que el respaldo no lo puede leer «anon» ni «authenticated».
-- sin usuario: solo comprueba la estructura y los permisos del respaldo como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_t text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA qf3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  foreach v_t in array array['conta_linea', 'conta_servicio', 'conta_gc_suscripcion', 'conta_gc_cliente'] loop
    if to_regclass('public.' || v_t) is null then raise exception 'PRUEBA qf3: falta la tabla public.%.', v_t; end if;
  end loop;
  foreach v_t in array array['importe_propio', 'hasta', 'empleado_nombre', 'suscripcion_gc_id', 'updated_by_name'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_linea' and column_name = v_t) then
      raise exception 'PRUEBA qf3: falta conta_linea.%.', v_t;
    end if;
  end loop;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_gc_suscripcion' and column_name = 'intervalo') then
    raise exception 'PRUEBA qf3: falta conta_gc_suscripcion.intervalo.';
  end if;
  if to_regprocedure('public.conta_linea_al_mes(uuid,date)') is null then raise exception 'PRUEBA qf3: falta conta_linea_al_mes.'; end if;
  if to_regclass('public.conta_qf3_respaldo') is not null and (has_table_privilege('anon', 'public.conta_qf3_respaldo', 'select')
       or has_table_privilege('authenticated', 'public.conta_qf3_respaldo', 'select')) then
    raise exception 'PRUEBA qf3: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA qf3: bien.';
end $$;
rollback;
