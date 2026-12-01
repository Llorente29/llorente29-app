-- supabase/vuelta-atras/20261130T0700_r23h_cp_municipio_ine.down.sql
--
-- R23h · La vuelta atrás: quita el catálogo de códigos postales del INE y su fuente. Va después de la de la 0701.
drop table if exists public.conta_cp_municipio;
delete from public.conta_catalogo_fuente where tabla in ('conta_cp_municipio', 'conta_cp_municipio.municipio');
drop table if exists public.conta_catalogo_fuente;
