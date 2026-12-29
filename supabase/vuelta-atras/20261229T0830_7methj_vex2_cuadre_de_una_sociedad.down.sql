-- supabase/vuelta-atras/20261229T0830_7methj_vex2_cuadre_de_una_sociedad.down.sql
-- VEX2 · La vuelta atrás: la cola, como la dejó CN6, y fuera lo nuevo. La tabla solo lleva qué sociedad se pidió y cuándo.
select public._restaurar_funcion('public.conta_erp10_cuadre_traidas_pendientes(date)', '20261229T0830_7methj_vex2_cuadre_de_una_sociedad');
drop function if exists public.conta_erp10_cuadre_pedir(uuid);
drop table if exists public.conta_erp10_cuadre_pedido;
