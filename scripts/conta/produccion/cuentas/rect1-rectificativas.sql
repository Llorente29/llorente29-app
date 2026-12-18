-- scripts/conta/produccion/cuentas/rect1-rectificativas.sql
--
-- RECT1 (0700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0700 cambia en caliente conta_venta_guardar y conta_impuesto_303_cajas (misma firma). No toca filas: un 303 cambia cuando
-- alguien pulsa «Calcular». Se mide que los 303, sus casillas, las rectificativas y las R del libro de IVA no se mueven durante
-- el ensayo, y que cada función sigue siendo una (sin sobrecargas).
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 303 guardados' clave, count(*)::text valor
    from public.tax_return t -- quieta: solo la cambian los botones del 303 de una persona, no durante el ensayo
   where t.form_code = '303' group by t.account_id
  union all
  select 2, 'cuenta ' || b.account_id || ' · casillas de 303', count(*)::text
    from public.tax_return_box b join public.tax_return t on t.id = b.tax_return_id -- quieta: como la de arriba
   where t.form_code = '303' group by b.account_id
  union all
  select 3, 'cuenta ' || ci.account_id || ' · rectificativas: cuántas y su suma', count(*)::text || ' / ' || coalesce(sum(ci.total), 0)::text
    from public.customer_invoice ci
   where ci.doc_type = 'rectificativa' and ci.created_at < timestamptz '2026-12-18 08:00:00+01' group by ci.account_id
  union all
  select 4, 'cuenta ' || v.account_id || ' · emitidas R en el libro de IVA', count(*)::text
    from public.vat_book_entry v
   where v.book = 'issued' and v.invoice_type like 'R%' and v.created_at < timestamptz '2026-12-18 08:00:00+01' group by v.account_id
  union all
  select 5, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.proname in ('conta_venta_guardar', 'conta_impuesto_303_cajas') group by p.proname
) t order by o, clave;
