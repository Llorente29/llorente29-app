-- supabase/vuelta-atras/20261229T0100_4tkmw3_mon1_otra_moneda.down.sql
--
-- MON1 · Las siete funciones como estaban y fuera lo nuevo. Los euros ya puestos se quedan puestos: son los importes de la factura. Solo se pierde lo que decía el papel
-- en su moneda; si alguna espera sus euros, primero se dicen o se aparta (si no, volvería a poder entrar por lo que pone el papel).
do $$ begin
  if to_regclass('public.conta_recibida_moneda') is null then return; end if;
  if exists (select 1 from public.conta_recibida_moneda m join public.supplier_invoice v on v.id = m.invoice_id
              where m.euros_set_at is null and v.status in ('en_revision', 'aprobada') and v.discarded_at is null and v.journal_entry_id is null) then
    raise exception 'MON1: hay facturas en otra moneda sin sus euros. Di antes lo que se cargó o apártalas.';
  end if;
end $$;
select public._restaurar_funcion('public._conta_estimacion_llegada_poner()', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public.supplier_invoice_repetida(uuid,uuid,text,text,date,numeric,uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public.conta_factura_para_revisar(uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public.conta_iva_dudoso_de(uuid,uuid[])', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public.conta_factura_espera(uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public._conta_iva_dudoso_frena(uuid,jsonb)', '20261229T0100_4tkmw3_mon1_otra_moneda');
select public._restaurar_funcion('public.conta_recibida_motivos(uuid,uuid)', '20261229T0100_4tkmw3_mon1_otra_moneda');
drop function if exists public.conta_recibida_en_euros(uuid, numeric, text);
drop function if exists public._conta_recibida_en_euros(uuid, numeric, text);
drop function if exists public._conta_otra_moneda(uuid);
drop function if exists public._conta_moneda_de(uuid);
drop table if exists public.conta_recibida_moneda;
