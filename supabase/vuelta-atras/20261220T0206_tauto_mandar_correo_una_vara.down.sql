-- supabase/vuelta-atras/20261220T0206_tauto_mandar_correo_una_vara.down.sql
-- TAUTO · La vuelta atrás de la 0206: _conta_crm_mandar_correo vuelve a su texto de antes (del respaldo, byte a byte).
-- No escribe datos: no hay nada que devolver.
select public._restaurar_funcion('public._conta_crm_mandar_correo(uuid,text,text)', '20261220T0206_tauto_mandar_correo_una_vara');
