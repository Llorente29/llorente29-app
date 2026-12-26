-- Vuelta atrás de la 1200 (VEN1): las tres funciones como estaban (del respaldo byte a byte) y el grupo 06 de ingresos como lo dejó AUT1.
-- La columna iva_ingreso se quita solo si no la usa ninguna venta (al deshacer la tanda, antes de fusionar). Si ya la usa alguna, se quedan las dos:
-- la venta y la columna. OJO: después de fusionar la leen el cuadre y la pantalla de los libros; primero se quita ese código y luego se pasa esto.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos');
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos');
select public._restaurar_funcion('public._conta_alt8_corregir_recibida(uuid,uuid,jsonb)', '20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos');
update public.conta_grupo_estimacion set casilla_130 = null, no_computa = true where tipo = 'ingresos' and codigo = '06';
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_emitida' and column_name = 'iva_ingreso')
     and not exists (select 1 from public.conta_estimacion_emitida where iva_ingreso is not null) then
    alter table public.conta_estimacion_emitida drop column iva_ingreso;
  end if;
end $$;
