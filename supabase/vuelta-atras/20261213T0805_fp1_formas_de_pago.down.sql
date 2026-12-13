-- supabase/vuelta-atras/20261213T0805_fp1_formas_de_pago.down.sql
--
-- FP1 · Vuelta atrás de la 0805: quita las tres funciones, la columna del prefijo y la tabla de lo decidido por cada
-- empresa (lo decidido se pierde; las formas de pago vuelven a ser lo que dicen GoCardless, el banco, el TPV y Stripe).
-- Va después de la de la 0806.
drop function if exists public.conta_cobro_redsys_prefijo_guardar(uuid, text, text);
drop function if exists public.conta_forma_pago_guardar(uuid, text, boolean, boolean, integer, text);
drop function if exists public.conta_formas_pago(uuid);
alter table public.conta_cobro_redsys drop column if exists pedido_prefijo;
drop table if exists public.conta_forma_pago;
