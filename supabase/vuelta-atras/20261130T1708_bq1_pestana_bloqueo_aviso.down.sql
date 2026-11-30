-- supabase/vuelta-atras/20261130T1708_bq1_pestana_bloqueo_aviso.down.sql
-- Vuelta atrás del aviso del BQ1: quita la dirección. Sin ella no sale ningún correo; los intentos se siguen apuntando.
delete from public.conta_bitrix_pestana_bloqueo_ajuste where clave = 'aviso_para';
