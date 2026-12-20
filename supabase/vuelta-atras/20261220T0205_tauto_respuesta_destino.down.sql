-- supabase/vuelta-atras/20261220T0205_tauto_respuesta_destino.down.sql
-- TAUTO · La vuelta atrás de la 0205: quita las cuatro nuevas (la interna y las tres RPC). Va DESPUÉS de la de la 0206
-- (que devuelve _conta_crm_mandar_correo a no usar la interna). No escribe datos.
drop function if exists public.conta_crm_contestar_correo(uuid, text, uuid);
drop function if exists public.conta_crm_mensaje_salida(uuid);
drop function if exists public.conta_crm_respuesta_destino(uuid);
drop function if exists public._conta_crm_correo_respuesta(uuid);
