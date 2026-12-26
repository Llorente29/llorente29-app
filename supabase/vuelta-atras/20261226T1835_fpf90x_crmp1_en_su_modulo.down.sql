-- supabase/vuelta-atras/20261226T1835_fpf90x_crmp1_en_su_modulo.down.sql
--
-- CRMP1 · la vuelta atrás: se quita de la lista de accesos; la tabla la quita la de la T1830.
delete from public.conta_acceso_recurso where origen = 'regla' and recurso = 'conta_crm_respuesta';
