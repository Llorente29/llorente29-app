-- supabase/vuelta-atras/20261229T1830_lfbg0u_iva_al_gasto_de_este_anio.down.sql
--
-- Vuelta atrás de la 20261229T1830: la función, desde su respaldo, y las dos del 1522 con el IVA como estaba. Lo que ya esté en los libros se queda.
select public._restaurar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261229T1830_lfbg0u_iva_al_gasto_de_este_anio');
delete from public.supplier_invoice_change where by_name = 'Sumied (corregido el 29/12)' and supplier_invoice_id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8');
update public.supplier_invoice set vat_non_deductible = false, vat_non_deductible_reason = null, vat_non_deductible_note = null
 where id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8') and vat_non_deductible_reason = 'otro' and vat_non_deductible_note like 'Este cliente no se deduce el IVA de sus compras%';
