-- supabase/vuelta-atras/20270101T0820_fm7x5b_drv8_caida_no_gasta_intentos.down.sql
--
-- DRV8 · La función, como estaba. No toca ninguna fila.
-- sin prueba con datos: solo devuelve el cuerpo anterior de la función, guardado al aplicar; no lee ni escribe filas.
select public._restaurar_funcion('public._conta_drive_apuntar(uuid,jsonb)', '20270101T0820_fm7x5b_drv8_caida_no_gasta_intentos');
