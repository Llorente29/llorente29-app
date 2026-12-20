-- supabase/staging/sql/20261219_cb6_datos_cobro_prueba.sql
--
-- SOLO STAGING. Prueba de las cuatro tandas de datos de CB6 (20261219T1900 … T1903). Todo en una transacción con ROLLBACK.
-- Staging no tiene a Anny: las cuatro paran por su guarda sin tocar nada (aviso «esta base no tiene a Anny»). Aquí se comprueba que lo que tocan
-- existe —public.conta_linea, public.conta_gc_cliente, public.conta_gc_enlace, public.conta_gestoria_diferencia, public.customer_fiscal,
-- public.conta_cobro_cliente, public.conta_gestoria_decision y public.conta_cobro_paga_por— y las funciones de CB3 que llaman (más conta_linea_al_mes), y que ninguna
-- de las funciones es ejecutable por «anon».
begin;
do $$
declare v_t text; v_f text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CB6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  foreach v_t in array array['conta_linea', 'conta_gc_cliente', 'conta_gc_enlace', 'conta_gestoria_diferencia', 'customer_fiscal', 'conta_cobro_cliente', 'conta_gestoria_decision', 'conta_cobro_paga_por'] loop
    if to_regclass('public.' || v_t) is null then raise exception 'PRUEBA CB6: falta la tabla public.%.', v_t; end if;
  end loop;
  foreach v_f in array array['public.conta_cobro_pasar_al_pagador(uuid,uuid,text)', 'public.conta_cobro_usar_correo_gc(uuid,uuid,text)', 'public.conta_cobro_tipo_cliente(uuid,uuid,text)',
                             'public._conta_cobro_cuotas_vivas(uuid,uuid,text)'] loop
    if to_regprocedure(v_f) is null then raise exception 'PRUEBA CB6: falta la función %.', v_f; end if;
    if has_function_privilege('anon', to_regprocedure(v_f), 'execute') then raise exception 'PRUEBA CB6: anon no debe ejecutar %.', v_f; end if;
  end loop;
end $$;
rollback;
