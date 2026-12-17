-- supabase/vuelta-atras/20261217T2100_btgor2_fecha_operacion.down.sql
--
-- Vuelta atrás de la 2100 (btgor2): las seis funciones restauradas de su respaldo (funcion_respaldo, guardado por la 2100 antes
-- de tocarlas), byte a byte; fuera el disparador, el CHECK y la columna operation_date. La columna solo se quita vacía: si
-- alguna factura ya la lleva (su registro de VeriFactu también), para y no toca nada; eso lo decide una persona.
do $$ begin
  if exists (select 1 from public.customer_invoice where operation_date is not null) then
    raise exception 'btgor2 · vuelta atrás: % factura(s) ya llevan fecha de operación; no se quita la columna sin que lo decida una persona.',
      (select count(*) from public.customer_invoice where operation_date is not null);
  end if;
end $$;
select public._restaurar_funcion('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public.conta_venta_emitir(uuid,text)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public.conta_vat_book_desde_asiento(uuid)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public._verifactu_alta_de_factura(uuid,text)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public._verifactu_carga_de_factura(uuid,text)', '20261217T2100_btgor2_fecha_operacion');
select public._restaurar_funcion('public.conta_erp10_emitidas_por_salir(uuid,date)', '20261217T2100_btgor2_fecha_operacion');
drop trigger if exists trg_customer_invoice_fecha_operacion on public.customer_invoice;
drop function if exists public._customer_invoice_fecha_operacion();
alter table public.customer_invoice drop constraint if exists customer_invoice_operation_date_check;
alter table public.customer_invoice drop column if exists operation_date;
