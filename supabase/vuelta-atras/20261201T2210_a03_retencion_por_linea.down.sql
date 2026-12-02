-- supabase/vuelta-atras/20261201T2210_a03_retencion_por_linea.down.sql
--
-- Vuelta atrás de la 2210 (A03): las cinco funciones como estaban, desde el respaldo que guardó la 2210, y fuera las dos
-- de ayuda y la columna de la retención de la línea. Si ya hay alguna línea con su retención (una factura emitida de la
-- autónoma), NO se quita la columna: se para y se mira a mano (quitarla cambiaría lo que dice una factura emitida).

select public._restaurar_funcion('public._conta_venta_cifras(uuid)', '20261201T2210_a03_retencion_por_linea');
select public._restaurar_funcion('public.conta_venta_guardar(uuid,uuid,jsonb,jsonb,text)', '20261201T2210_a03_retencion_por_linea');
select public._restaurar_funcion('public.conta_qbo_emitir(uuid,text,text,jsonb,jsonb,boolean,text)', '20261201T2210_a03_retencion_por_linea');
select public._restaurar_funcion('public._conta_qbo_contasimple_cobros(uuid,text)', '20261201T2210_a03_retencion_por_linea');
select public._restaurar_funcion('public.conta_qbo_contasimple_del_mes(uuid,text)', '20261201T2210_a03_retencion_por_linea');
drop function if exists public._conta_qbo_contasimple_de(uuid);
drop function if exists public._conta_qbo_empresa_retiene(uuid);
do $$ begin
  if exists (select 1 from public.customer_invoice_line where withholding_rate_id is not null) then
    raise exception 'A03 · vuelta atrás: hay líneas de factura con su retención; la columna no se quita. Míralo a mano.';
  end if;
end $$;
alter table public.customer_invoice_line drop column if exists withholding_rate_id;
