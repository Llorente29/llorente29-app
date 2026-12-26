-- supabase/vuelta-atras/20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores.down.sql
-- SOC4 · Las dos funciones como estaban (del respaldo, byte a byte). Lo ya dado de alta se queda igual. Vuelve a tardar más con cada alta.
select public._restaurar_funcion('public.conta_alta_sociedad_empresa(uuid,uuid,jsonb)', '20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores');
select public._restaurar_funcion('public.company_chart_activate(uuid,boolean,text)', '20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores');
