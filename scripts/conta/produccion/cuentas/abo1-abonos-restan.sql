-- scripts/conta/produccion/cuentas/abo1-abonos-restan.sql
--
-- ABO1 (2130) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2130 cambia en caliente conta_impuesto_303_apuntes y conta_banco_est_procesar (misma firma). No toca filas: un 303
-- cambia cuando alguien pulsa «Calcular». Se mide que los 303, sus casillas y los abonos recibidos no se mueven durante el
-- ensayo, y que cada función sigue siendo una (sin sobrecargas).
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · 303 guardados' clave, count(*)::text valor
    from public.tax_return t -- quieta: solo la cambian los botones del 303 de una persona, no durante el ensayo
   where t.form_code = '303' group by t.account_id
  union all
  select 2, 'cuenta ' || b.account_id || ' · casillas de 303', count(*)::text
    from public.tax_return_box b join public.tax_return t on t.id = b.tax_return_id -- quieta: como la de arriba
   where t.form_code = '303' group by b.account_id
  union all
  select 3, 'cuenta ' || si.account_id || ' · abonos recibidos: cuántos y su suma', count(*)::text || ' / ' || coalesce(sum(si.grand_total), 0)::text
    from public.supplier_invoice si
   where si.doc_kind = 'credit_note' and si.created_at < timestamptz '2026-12-17 21:30:00+01' group by si.account_id
  union all
  select 4, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.proname in ('conta_impuesto_303_apuntes', 'conta_banco_est_procesar') group by p.proname
) t order by o, clave;
