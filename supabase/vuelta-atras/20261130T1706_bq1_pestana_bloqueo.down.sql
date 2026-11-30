-- supabase/vuelta-atras/20261130T1706_bq1_pestana_bloqueo.down.sql
-- Vuelta atrás del BQ1: quita las dos funciones y las tres tablas (la lista, los intentos y el ajuste del aviso). Antes de aplicarla, la función
-- conta-bitrix-pestana tiene que volver a la versión sin bloqueo: con esta, sin la función de la base, nadie ve la pestaña.
drop function if exists public.conta_bitrix_pestana_bloqueo_avisado(bigint, text, text);
drop function if exists public.conta_bitrix_pestana_bloqueo(text, text, text, text);
drop table if exists public.conta_bitrix_pestana_bloqueo_ajuste;
drop table if exists public.conta_bitrix_pestana_bloqueo_intento;
drop table if exists public.conta_bitrix_pestana_bloqueado;
