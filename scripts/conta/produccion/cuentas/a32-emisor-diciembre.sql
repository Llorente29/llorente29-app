-- scripts/conta/produccion/cuentas/a32-emisor-diciembre.sql
--
-- A32 · El emisor de diciembre · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0100 cambia la clave de conta_factura_sumied_emitida; la 0105 añade a conta_cegid_incidencia la marca «solo en Sumied» y el
-- disparador de lo facturado; la 0110, once funciones del emisor (y añade ocho). Ninguna escribe en
-- filas de datos. Se mide, de QBO y de la autónoma (regla 9: por empresa), que las facturas ya emitidas por Sumied (número, fecha,
-- total y su asiento), sus cobros y los trabajos de emitir no se mueven, y que no hay ningún trabajo de emitir en marcha.
select clave, valor from (
  select 0 o, e.company_id, 'facturas de Sumied · n · por mes · huella' clave,
         count(*) || ' · ' || string_agg(distinct e.mes, ',') || ' · '
         || coalesce(left(md5(string_agg(concat_ws('|', e.mes, e.serie, e.cliente, i.number_text, i.issue_date, i.total, je.entry_date), ';' order by i.number_text)), 12), 'ninguna') valor
    from public.conta_factura_sumied_emitida e join public.customer_invoice i on i.id = e.invoice_id
    left join public.journal_entry je on je.id = i.entry_id
   where e.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
   group by e.company_id
    -- quieta: nadie emite durante el ensayo (lo avisa Julio); si se mueve, para y se repite
  union all
  select 1, f.company_id, 'cobros con factura · n · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(f.gc_id || '>' || f.invoice_id, ';' order by f.gc_id)), 12), 'ninguno')
    from public.conta_gc_cobro_factura f
   where f.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
   group by f.company_id
    -- quieta: nadie emite durante el ensayo
  union all
  select 2, q.company_id, 'trabajos de emitir · n · hechas',
         count(*) || ' · ' || coalesce(sum(q.hechas), 0)
    from public.conta_qbo_emision q
   where q.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
   group by q.company_id
    -- quieta: nadie emite durante el ensayo
  union all
  select 3, null, 'trabajos de emitir en marcha', count(*)::text from public.conta_qbo_emision where estado = 'pedido'
    -- quieta: 0; nadie emite durante el ensayo
) t order by o, company_id, clave;
