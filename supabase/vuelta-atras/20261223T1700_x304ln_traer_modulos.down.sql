-- supabase/vuelta-atras/20261223T1700_x304ln_traer_modulos.down.sql
-- Vuelta atrás del MODT1: las nueve funciones como estaban (del respaldo, byte a byte) y fuera el 131 de la tabla de modelos.
-- Si ya hay alguna empresa con su 131 (una obligación o una declaración), la fila del modelo se queda: borrarla rompería su calendario, y sin
-- las funciones nadie la usa. Quien ya se haya dado de alta en módulos sigue en módulos: su régimen no se toca.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261223T1700_x304ln_traer_modulos');
select public._restaurar_funcion('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261223T1700_x304ln_traer_modulos');
select public._restaurar_funcion('public.conta_alta_erp10_codigo(uuid,jsonb,uuid)', '20261223T1700_x304ln_traer_modulos');
select public._restaurar_funcion('public.conta_impuesto_reglas(uuid)', '20261223T1700_x304ln_traer_modulos');
select public._restaurar_funcion('public.conta_impuesto_cadencia_de(uuid,text)', '20261223T1700_x304ln_traer_modulos');
select public._restaurar_funcion('public._conta_traida_libros_vivas()', '20261223T1700_x304ln_traer_modulos');
select public._restaurar_funcion('public._conta_traida_libros_presentado(uuid,date,date)', '20261223T1700_x304ln_traer_modulos');
select public._restaurar_funcion('public.conta_erp10_traida_libros_ver(uuid)', '20261223T1700_x304ln_traer_modulos');
select public._restaurar_funcion('public.conta_erp10_cuadre_por_cuadrar(date)', '20261223T1700_x304ln_traer_modulos');
delete from public.tax_form f where f.code = '131'
   and not exists (select 1 from public.tax_obligation o where o.form_code = '131')
   and not exists (select 1 from public.tax_return r where r.form_code = '131')
   and not exists (select 1 from public.tax_form_deadline t where t.form_code = '131');
