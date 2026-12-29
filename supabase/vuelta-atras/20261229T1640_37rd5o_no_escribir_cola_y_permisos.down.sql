-- supabase/vuelta-atras/20261229T1640_37rd5o_no_escribir_cola_y_permisos.down.sql
-- Vuelta atrás de NOE1b: quita el freno de borrar y devuelve las tres funciones a como estaban, del respaldo.
drop trigger if exists conta_crm_no_escribir_quitar on public.conta_crm_no_escribir;
drop function if exists public._noe1_t_quitar();
select public._restaurar_funcion('public.conta_crm_canal_correo_por_enviar(integer)', '20261229T1640_37rd5o_no_escribir_cola_y_permisos');
select public._restaurar_funcion('public.conta_crm_canal_wa_por_enviar(integer)', '20261229T1640_37rd5o_no_escribir_cola_y_permisos');
select public._restaurar_funcion('public.conta_no_escribir_poner(uuid,text[],text,boolean)', '20261229T1640_37rd5o_no_escribir_cola_y_permisos');
