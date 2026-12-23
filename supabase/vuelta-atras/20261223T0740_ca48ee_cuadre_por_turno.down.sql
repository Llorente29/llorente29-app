-- supabase/vuelta-atras/20261223T0740_ca48ee_cuadre_por_turno.down.sql
-- El cuadre de la noche, otra vez por el identificador de la empresa.
select public._restaurar_funcion('public.conta_erp10_cuadre_reservar(date,uuid)', '20261223T0740_ca48ee_cuadre_por_turno');
