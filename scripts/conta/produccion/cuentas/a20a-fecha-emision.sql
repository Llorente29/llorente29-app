-- scripts/conta/produccion/cuentas/a20a-fecha-emision.sql
--
-- A20a · La fecha de las facturas de «Facturar el mes» · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0100 añade _conta_qbo_fecha_emision y cambia cuatro funciones (conta_qbo_emitir, conta_qbo_comprobar,
-- conta_qbo_emision_pedir y conta_qbo_simplificadas_emitir). No escribe en ninguna fila. Se mide, de QBO y de la autónoma
-- (regla 9: por empresa), que las facturas ya emitidas por Sumied (número, fecha y total) y sus asientos no se mueven, y que no
-- hay ningún trabajo de emitir en marcha.
select clave, valor from (
  select 0 o, e.company_id, 'facturas de Sumied · n · fechas · total · huella' clave,
         count(*) || ' · ' || coalesce(min(i.issue_date)::text, '-') || '…' || coalesce(max(i.issue_date)::text, '-') || ' · ' || coalesce(sum(i.total), 0) || ' · '
         || coalesce(left(md5(string_agg(concat_ws('|', i.number_text, i.issue_date, i.total, je.entry_date, je.document_date), ';' order by i.number_text)), 12), 'ninguna') valor
    from public.conta_factura_sumied_emitida e join public.customer_invoice i on i.id = e.invoice_id
    left join public.journal_entry je on je.id = i.entry_id
   where e.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
   group by e.company_id
    -- quieta: nadie emite durante el ensayo (lo avisa Julio); si se mueve, para y se repite
  union all
  select 1, s.company_id, 'simplificadas de Sumied · n · fechas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', i.number_text, i.issue_date, i.total), ';' order by i.number_text)), 12), 'ninguna')
    from public.conta_qbo_simplificada_emitida s join public.customer_invoice i on i.id = s.invoice_id
   where s.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
   group by s.company_id
    -- quieta: nadie emite durante el ensayo
  union all
  select 2, null, 'trabajos de emitir en marcha', count(*)::text from public.conta_qbo_emision where estado = 'pedido'
    -- quieta: 0; nadie emite durante el ensayo
) t order by o, company_id, clave;
