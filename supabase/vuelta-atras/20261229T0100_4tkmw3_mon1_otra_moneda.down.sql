-- supabase/vuelta-atras/20261229T0100_4tkmw3_mon1_otra_moneda.down.sql
--
-- MON1 · Las seis funciones como estaban y fuera lo nuevo. Los euros ya puestos se quedan puestos: son los importes de la factura. Solo se pierde lo que decía el papel
-- en su moneda; si alguna espera sus euros, primero se dicen o se aparta (si no, volvería a poder entrar por lo que pone el papel).
do $$ begin
  if exists (select 1 from public.supplier_invoice where original_currency is not null and euros_set_at is null and status in ('en_revision', 'aprobada') and discarded_at is null and journal_entry_id is null) then
    raise exception 'MON1: hay facturas en otra moneda sin sus euros. Di antes lo que se cargó o apártalas.';
  end if;
end $$;
select public._restaurar_funcion('public.supplier_invoice_repetida(uuid,uuid,text,text,date,numeric,uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public.conta_factura_para_revisar(uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public.conta_iva_dudoso_de(uuid,uuid[])', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public.conta_factura_espera(uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public._conta_iva_dudoso_frena(uuid,jsonb)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public.conta_recibida_motivos(uuid,uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
drop trigger if exists mon1_moneda_leida on public.supplier_invoice;
drop trigger if exists mon1_sin_euros_no_entra on public.conta_estimacion_grupo;
drop function if exists public.conta_recibida_en_euros(uuid, numeric, text);
drop function if exists public._conta_recibida_en_euros(uuid, numeric, text);
drop function if exists public.tg_mon1_moneda_leida();
drop function if exists public.tg_mon1_sin_euros_no_entra();
drop function if exists public._conta_otra_moneda(uuid);
alter table public.supplier_invoice drop constraint if exists supplier_invoice_original_currency_chk;
alter table public.supplier_invoice drop column if exists original_currency, drop column if exists original_total, drop column if exists euros_set_at, drop column if exists euros_set_by_name;
