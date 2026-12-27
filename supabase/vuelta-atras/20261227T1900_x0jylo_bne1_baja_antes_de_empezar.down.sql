-- supabase/vuelta-atras/20261227T1900_x0jylo_bne1_baja_antes_de_empezar.down.sql
--
-- Vuelta atrás de la BNE1: la función de antes, restaurada del respaldo byte a byte. Una cuota quitada con la nueva no se repone: está entera en
-- conta_gestoria_cambio («borrado»).
select public._restaurar_funcion('public.conta_gestoria_baja_linea(uuid,date)', '20261227T1900_x0jylo');
