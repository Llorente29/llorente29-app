-- supabase/vuelta-atras/20261130T1707_bq1_pestana_bloqueo_datos.down.sql
-- Vuelta atrás de los datos del BQ1: quita los dos usuarios bloqueados del Bitrix24 de QBO (vuelven a ver la pestaña como antes).
delete from public.conta_bitrix_pestana_bloqueado where portal = 'crm.asesoriaqbo.es' and usuario_id in ('1', '547');
