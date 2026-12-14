-- supabase/vuelta-atras/20261214T1100_fp2a_enlace_recibo.down.sql
--
-- FP2a · Vuelta atrás de la 1100: las tres funciones vuelven a las de antes (desde su respaldo), se quitan las dos funciones
-- nuevas y las columnas del enlace de recibo, y los enlaces de recibos que hubiera se borran (no tienen factura: invoice_id
-- vuelve a ser obligatorio).
select public._restaurar_funcion('public._s01_enlace_cobrar(uuid,numeric,text,text,text,date)', '20261214T1100_fp2a_enlace_recibo');
select public._restaurar_funcion('public.conta_enlace_pago_datos(text)', '20261214T1100_fp2a_enlace_recibo');
select public._restaurar_funcion('public.conta_enlace_pago_ver(text)', '20261214T1100_fp2a_enlace_recibo');
drop function if exists public._fp2a_enlace_recibo_cobrado(uuid, numeric, text, text, text);
drop function if exists public.conta_enlace_pago_recibo(uuid, integer);
delete from public.conta_enlace_pago where recibo_id is not null;
drop index if exists public.conta_enlace_pago_recibo_abierto;
alter table public.conta_enlace_pago drop constraint if exists conta_enlace_pago_de_que;
alter table public.conta_enlace_pago drop column if exists importe_cent;
alter table public.conta_enlace_pago drop column if exists recibo_id;
alter table public.conta_enlace_pago alter column invoice_id set not null;
