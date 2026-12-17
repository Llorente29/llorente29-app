-- supabase/vuelta-atras/20261217T2105_tauto2_recuperar_15h.down.sql
--
-- TAUTO2 · Vuelta atrás de la recuperación de las 15 h: borra SOLO las filas que metió esa migración (origen =
-- 'recuperar_15h_20261217') y que sigan pendientes. Las que el reloj ya procesó (procesando, hecho, error) se quedan: ya
-- hay tareas creadas a partir de ellas. La columna origen se queda (nula en las demás).
-- sin prueba con datos: solo borra por su marca; la prueba de la migración lo comprueba.
set local lock_timeout = '20s';
delete from public.conta_crm_mensaje_analisis where origen = 'recuperar_15h_20261217' and estado = 'pendiente';
