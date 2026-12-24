-- supabase/vuelta-atras/20261224T1300_jzj6ay_car4_correo_solo_con_bienvenida.down.sql
--
-- Devuelve _conta_crm_correo_poner como estaba. Ojo: vuelven a salir correos a quien aún no ha hecho la bienvenida.
select public._restaurar_funcion('public._conta_crm_correo_poner(uuid,uuid,text,text,text,text)', '20261224T1300_jzj6ay_car4_correo_solo_con_bienvenida');
