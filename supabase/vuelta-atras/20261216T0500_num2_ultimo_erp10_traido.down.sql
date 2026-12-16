-- supabase/vuelta-atras/20261216T0500_num2_ultimo_erp10_traido.down.sql
--
-- Vuelta atrás de la 0500 (NUM2): _conta_qbo_ultimo_cegid restaurada de su respaldo (funcion_respaldo, guardado por la 0500 antes
-- de tocarla), byte a byte, la de producción. No toca contadores ni filas.
select public._restaurar_funcion('public._conta_qbo_ultimo_cegid(uuid,int,text)', '20261216T0500_num2_ultimo_erp10_traido');
