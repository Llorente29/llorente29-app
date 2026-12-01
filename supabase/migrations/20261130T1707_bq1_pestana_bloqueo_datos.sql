-- supabase/migrations/20261130T1707_bq1_pestana_bloqueo_datos.sql
--
-- BQ1 · Los dos usuarios del Bitrix24 de QBO que no ven nada de Sumied en la pestaña (Julio, 30/11). Solo el
-- portal y el número de usuario de Bitrix24: ni nombres ni correos en el repositorio.
-- Vuelta atrás: supabase/vuelta-atras/20261130T1707_bq1_pestana_bloqueo_datos.down.sql

insert into public.conta_bitrix_pestana_bloqueado (portal, usuario_id, motivo, quien) values
  ('crm.asesoriaqbo.es', '1', 'bloqueado por decisión de Julio', 'Julio'),
  ('crm.asesoriaqbo.es', '547', 'bloqueado por decisión de Julio', 'Julio')
on conflict (portal, usuario_id) do nothing;
