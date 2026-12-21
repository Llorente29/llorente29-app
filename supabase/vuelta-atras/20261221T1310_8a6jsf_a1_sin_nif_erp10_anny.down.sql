-- supabase/vuelta-atras/20261221T1310_8a6jsf_a1_sin_nif_erp10_anny.down.sql
-- A1c · La vuelta atrás: fuera la columna nueva sin_nif_erp10 (solo la lee el cuadre).
-- cambia: public.conta_estimacion_erp10_tipo · prueba: supabase/staging/sql/20261221_a1_vinculos_repetidas_prueba.sql
set local lock_timeout = '20s';
alter table public.conta_estimacion_erp10_tipo drop column if exists sin_nif_erp10;
