-- supabase/vuelta-atras/20261222T0900_fyi2mg_lote_como_erp10.down.sql
-- LOTE22 · La vuelta atrás: las seis funciones como estaban (del respaldo) y las dos filas de catálogo fuera, si nadie las usa ya.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
set local lock_timeout = '20s';
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261222T0900_fyi2mg_lote_como_erp10');
select public._restaurar_funcion('public._conta_alt8_corregir_recibida(uuid,uuid,jsonb)', '20261222T0900_fyi2mg_lote_como_erp10');
select public._restaurar_funcion('public.conta_erp10_cuadre_reservar(date,uuid)', '20261222T0900_fyi2mg_lote_como_erp10');
select public._restaurar_funcion('public.conta_factura_desde_lectura(uuid,uuid)', '20261222T0900_fyi2mg_lote_como_erp10');
select public._restaurar_funcion('public.conta_recibida_guardar(uuid,jsonb,text)', '20261222T0900_fyi2mg_lote_como_erp10');
select public._restaurar_funcion('public.conta_recibida_modificar_entera(uuid,jsonb,jsonb,text)', '20261222T0900_fyi2mg_lote_como_erp10');
drop function if exists public._conta_retencion_vale(public.withholding_rate, uuid, uuid, date);
do $$ begin
  delete from public.withholding_rate where is_system and code = 'estimacion_objetiva' and rate = 1;
exception when foreign_key_violation then raise notice 'LOTE22: el tipo del 1 %% ya lo usa alguna factura: se queda.';
end $$;
delete from public.conta_grupo_estimacion g where g.tipo = 'gastos' and g.codigo = '30'
   and not exists (select 1 from public.conta_estimacion_grupo x where x.grupo = '30' and x.documento = 'recibida')
   and not exists (select 1 from public.conta_estimacion_linea l where l.grupo = '30')
   and not exists (select 1 from public.conta_otro_movimiento_linea l where l.grupo = '30');
update public.conta_grupo_estimacion set descripcion = 'BIEN DE INVERSIÓN' where tipo = 'gastos' and codigo = '29' and descripcion like 'SUPLIDOS O BIEN%';
