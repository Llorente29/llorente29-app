-- supabase/vuelta-atras/20261226T2035_fpf90x_chat_web_e_ia_en_su_modulo.down.sql
--
-- CHW1 y CRMI1 · la vuelta atrás: se quitan de la lista de accesos; las tablas y las funciones las quitan las de la T1930 y la T2030.
delete from public.conta_acceso_recurso where origen = 'regla' and recurso in ('conta_crm_chat_web', 'conta_crm_chat_visita', 'conta_crm_tarea_ia', 'conta_crm_chats_web', 'conta_crm_chat_web_guardar',
  'conta_crm_chat_web_estado', 'conta_crm_chat_web_responder', 'conta_crm_chat_web_ver', 'conta_crm_chat_web_empezar', 'conta_crm_chat_web_seguir', 'conta_crm_tarea_ia_material', 'conta_crm_tarea_ia_guardar');
