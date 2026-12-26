-- Vuelta atrás de AVI1: las tres funciones como estaban (del respaldo), sin la tabla de pausas ni la columna.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.system_alert_queue_drain()', '20261226T0900_in0ax3_avi1_menos_correos');
select public._restaurar_funcion('public._aviso_poner_en_cola(text,text,text,text,uuid,uuid,uuid,text,integer)', '20261226T0900_in0ax3_avi1_menos_correos');
select public._restaurar_funcion('public.conta_alta_bloque_revisar_cuadre(timestamptz)', '20261226T0900_in0ax3_avi1_menos_correos');
drop table if exists public.aviso_pausado;
alter table public.conta_alta_bloque_item drop column if exists avisado_en;
