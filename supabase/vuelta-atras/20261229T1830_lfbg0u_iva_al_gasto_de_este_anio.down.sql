-- supabase/vuelta-atras/20261229T1830_lfbg0u_iva_al_gasto_de_este_anio.down.sql
--
-- Vuelta atrás de la 20261229T1830: la función, desde su respaldo, y las dos del 1522 con el IVA como estaba. Lo que ya esté en los libros se queda, y también las del 1522 que ya
-- estén en Cegid o en un trimestre cerrado: ahí no se cambia si su IVA se deduce, y sin saltarlas no volvería nada.
select public._restaurar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261229T1830_lfbg0u_iva_al_gasto_de_este_anio');
do $$
declare v uuid;
begin
  for v in select i.id from public.supplier_invoice i
            where i.id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8') and i.vat_non_deductible_reason = 'otro' and i.vat_non_deductible_note like 'Este cliente no se deduce el IVA de sus compras%'
              and not exists (select 1 from public.conta_estimacion_erp10 x where x.company_id = i.company_id and x.tipo = 'recibida' and x.documento_id = i.id)
              and not exists (select 1 from public.conta_erp10_vinculo k where k.company_id = i.company_id and k.modo = 'estimacion' and k.clase = 'recibida' and k.doc_id = i.id)
              and not public.conta_mes_cerrado(i.company_id, i.invoice_date) and public.conta_iva_presentado(i.company_id, i.invoice_date) is null
              and public._conta_traida_libros_presentado(i.company_id, i.invoice_date) is null
              and not exists (select 1 from public.fiscal_period_lock l where l.company_id = i.company_id and l.month = date_trunc('month', i.invoice_date)::date and l.reopened_at is null) loop
    update public.supplier_invoice set vat_non_deductible = false, vat_non_deductible_reason = null, vat_non_deductible_note = null where id = v;
    delete from public.supplier_invoice_change where by_name = 'Sumied (corregido el 29/12)' and supplier_invoice_id = v;
  end loop;
end $$;
