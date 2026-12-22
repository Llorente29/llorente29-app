-- supabase/vuelta-atras/20261222T2230_dkiqch_rectificativas_solas_y_un_turno.down.sql
-- ESP5 · vuelta atrás: las tres funciones desde su respaldo, y fuera el turno y el interruptor.
select public._restaurar_funcion('public.conta_erp10_cola(integer)', '20261222T2230_dkiqch_rectificativas_solas_y_un_turno');
select public._restaurar_funcion('public.conta_erp10_pdf_pendientes(integer)', '20261222T2230_dkiqch_rectificativas_solas_y_un_turno');
select public._restaurar_funcion('public.conta_erp10_emitidas_por_salir(uuid,date)', '20261222T2230_dkiqch_rectificativas_solas_y_un_turno');
drop function if exists public.conta_erp10_turno_tomar(uuid, text, integer);
drop function if exists public.conta_erp10_turno_soltar(uuid, uuid);
drop table if exists public.conta_erp10_salida_turno;
alter table public.conta_erp10_salida_empresa drop column if exists rectificativas_solas;
alter table public.conta_erp10_envio drop column if exists por_mirar;
