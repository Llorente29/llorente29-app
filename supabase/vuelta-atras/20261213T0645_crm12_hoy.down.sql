-- supabase/vuelta-atras/20261213T0645_crm12_hoy.down.sql
--
-- CRM12 · Vuelta atrás de la 0645: quita la función de la pantalla Hoy. No hay tablas ni filas que devolver.
drop function if exists public.conta_crm_hoy_fichas(uuid, text, integer, integer);
