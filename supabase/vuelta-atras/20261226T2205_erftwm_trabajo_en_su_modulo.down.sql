-- supabase/vuelta-atras/20261226T2205_erftwm_trabajo_en_su_modulo.down.sql
--
-- TRR1 · la vuelta atrás: se quitan de la lista de accesos; las tablas y las funciones las quita la de la T2200.
delete from public.conta_acceso_recurso where origen = 'regla' and recurso ~ '^conta_crm_trabajo';
