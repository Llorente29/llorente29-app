-- supabase/vuelta-atras/20261226T1540_d5szpu_soc4_dos_veces_en_erp10.down.sql
-- SOC4 · Las dos funciones como estaban (del respaldo, byte a byte) y fuera las dos que preguntan. Lo ya traído se queda.
select public._restaurar_funcion('public._conta_traer_seguir(uuid,timestamptz)', '20261226T1540_d5szpu_soc4_dos_veces_en_erp10');
select public._restaurar_funcion('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', '20261226T1540_d5szpu_soc4_dos_veces_en_erp10');
drop function if exists public._conta_alta_sociedad_doble_aqui(uuid, uuid, text, numeric);
drop function if exists public._conta_alta_sociedad_doble(uuid, uuid, text, numeric);
