-- supabase/vuelta-atras/20261225T2355_c47bxi_ren22_datos_de_hacienda.down.sql
--
-- REN22 · la vuelta atrás. Se pueden volver a pedir a Hacienda: se quita con lo que tenga.
drop function if exists public.conta_renta_fiscales(uuid, integer, uuid);
drop function if exists public.conta_renta_fiscal_guardar(uuid, uuid, jsonb, text, text);
drop function if exists public.conta_renta_fiscal_pedir(uuid);
drop table if exists public.conta_renta_fiscal;
