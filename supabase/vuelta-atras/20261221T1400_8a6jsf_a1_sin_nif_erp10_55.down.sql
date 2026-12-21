-- supabase/vuelta-atras/20261221T1400_8a6jsf_a1_sin_nif_erp10_55.down.sql
-- A1d · La vuelta atrás: la 55 de 2025 de Anny sin la marca.
-- cambia: public.conta_estimacion_erp10_tipo · prueba: supabase/staging/sql/20261221_a1_vinculos_repetidas_prueba.sql
set local lock_timeout = '20s';
update public.conta_estimacion_erp10_tipo set sin_nif_erp10 = false
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and ejercicio = 2025 and actividad = 2 and numero = 55 and sin_nif_erp10;
