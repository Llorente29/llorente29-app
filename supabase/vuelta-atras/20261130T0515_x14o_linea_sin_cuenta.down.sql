-- supabase/vuelta-atras/20261130T0515_x14o_linea_sin_cuenta.down.sql
-- X14o · La vuelta atrás: conta_traer_cargar y _conta_traer_seguir de sus respaldos (con el X14n). No cambia ninguna fila.
select public._restaurar_funcion('public._conta_traer_seguir(uuid,timestamp with time zone)', '20261130T0515_x14o_linea_sin_cuenta');
select public._restaurar_funcion('public.conta_traer_cargar(uuid,text,jsonb,text)', '20261130T0515_x14o_linea_sin_cuenta');
