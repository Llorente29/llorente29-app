-- supabase/vuelta-atras/20261129T1850_r23d_suplidos.down.sql
--
-- Vuelta atrás de 20261129T1850_r23d_suplidos. Para si alguna factura lleva suplidos: una factura emitida no se toca (se
-- corrige con una rectificativa). Si no lleva ninguna: conta_venta_emitir y conta_qbo_emitir vuelven a ser las de antes,
-- desde su respaldo; y se quitan la tabla, la columna y las funciones nuevas. Las 521 que se hayan abierto se quedan: son
-- del plan de la empresa.

do $$ begin
  if exists (select 1 from public.customer_invoice_suplido) then
    raise exception 'R23d: hay facturas con suplidos: una factura emitida no se toca (se corrige con una rectificativa). No se deshace.';
  end if;
end $$;

select public._restaurar_funcion('public.conta_venta_emitir(uuid,text)', '20261129T1850_r23d_suplidos');
select public._restaurar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261129T1850_r23d_suplidos');
drop function if exists public.conta_qbo_comprobar(uuid, text, text, jsonb, jsonb, text);
drop function if exists public._conta_qbo_cuenta_suplido(uuid, uuid, bigint, uuid, boolean, text);
drop function if exists public.conta_qbo_cuentas_suplido(uuid, int[]);
drop function if exists public._conta_qbo_cuentas_521(uuid, uuid);
drop table if exists public.customer_invoice_suplido;
alter table public.customer_invoice drop column if exists suplidos;
