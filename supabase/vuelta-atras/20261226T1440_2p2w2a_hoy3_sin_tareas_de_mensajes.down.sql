-- Vuelta atrás de 20261226T1440_2p2w2a_hoy3_sin_tareas_de_mensajes: vuelve a crear «Contestar a…» y fuera las dos funciones. Va DESPUÉS de la de la 1441, que las usa.
-- sin prueba con datos: solo restaura una función respaldada y quita dos; las tareas las devuelve la vuelta atrás de la 1441.
select public._restaurar_funcion('public.conta_crm_canal_avisar(interval)', '20261226T1440_2p2w2a_hoy3_sin_tareas_de_mensajes');
drop function if exists public._conta_crm_sueltas_devolver(uuid, timestamptz);
drop function if exists public._conta_crm_sueltas_archivar(uuid, timestamptz, timestamptz);
