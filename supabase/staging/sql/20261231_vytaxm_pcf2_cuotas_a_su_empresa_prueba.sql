-- supabase/staging/sql/20261231_vytaxm_pcf2_cuotas_a_su_empresa_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda 20261231T1540 (PCF2, cinco cuotas de QBO a la empresa que las paga). Todo en una transacción con ROLLBACK.
-- Staging no tiene a QBO: la tanda sale por su guarda sin tocar nada. Aquí se comprueba que lo que toca existe —public.conta_linea (con
-- importe_propio, hasta, baja_el, suscripcion_gc_id), public.conta_tarifa (con party_id, hasta), public.conta_gc_importacion (con party_id,
-- linea_id), public.conta_gc_suscripcion y public.conta_cobro_cliente— y conta_linea_al_mes, y que el respaldo no lo puede leer «anon» ni
-- «authenticated».
-- sin usuario: solo comprueba la estructura y los permisos del respaldo como postgres; la tanda es de datos y no la ejecuta ningún usuario.
begin;
do $$
declare v_c record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA pcf2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  for v_c in select * from (values
      ('conta_linea', 'party_id'), ('conta_linea', 'importe_propio'), ('conta_linea', 'hasta'), ('conta_linea', 'baja_el'), ('conta_linea', 'suscripcion_gc_id'),
      ('conta_linea', 'updated_by_name'), ('conta_tarifa', 'party_id'), ('conta_tarifa', 'hasta'), ('conta_gc_importacion', 'party_id'), ('conta_gc_importacion', 'linea_id'),
      ('conta_gc_suscripcion', 'gc_cliente_id'), ('conta_gc_suscripcion', 'intervalo'), ('conta_cobro_cliente', 'gc_cliente_id'), ('conta_cobro_cliente', 'forma_cobro')) x (t, c) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v_c.t and column_name = v_c.c) then
      raise exception 'PRUEBA pcf2: falta %.%.', v_c.t, v_c.c;
    end if;
  end loop;
  if to_regprocedure('public.conta_linea_al_mes(uuid,date)') is null then raise exception 'PRUEBA pcf2: falta conta_linea_al_mes.'; end if;
  if to_regclass('public.conta_pcf2_respaldo') is not null and (has_table_privilege('anon', 'public.conta_pcf2_respaldo', 'select')
       or has_table_privilege('authenticated', 'public.conta_pcf2_respaldo', 'select')) then
    raise exception 'PRUEBA pcf2: el respaldo se puede leer desde fuera.';
  end if;
  raise notice 'PRUEBA pcf2: bien.';
end $$;
rollback;
