-- scripts/conta/produccion/cuentas/req1-recargo-303.sql
--
-- REQ1 (19/12) · LO QUE CUENTA LA TANDA DEL RECARGO EN EL 303, antes y después. SOLO LEE.
-- La tanda no escribe filas: cambia cuatro funciones del 303. Lo que no puede cambiar: los apuntes con recargo (hoy ninguno) y los
-- 303 ya calculados. Lo que cambia: que las cuatro funciones llevan la marca REQ1. Por cuenta (regla 9).
select clave, valor from (
  select 1 o, 'funciones del 303 con la marca REQ1 (de 4)' clave,
    (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
      and proname in ('conta_impuesto_303_cajas', '_conta_303_libro_por_casilla', 'conta_impuesto_303_desde_libro', 'conta_impuesto_303_calcular')
      and position('REQ1' in pg_get_functiondef(oid)) > 0)::text valor
  union all
  select 2, 'cuenta ' || v.account_id || ' · apuntes del libro de IVA con recargo', count(*)::text
    from public.vat_book_entry v where coalesce(v.surcharge_amount, 0) <> 0 group by v.account_id
  union all
  select 3, 'todas las cuentas · apuntes del libro de IVA con recargo', count(*)::text
    from public.vat_book_entry v where coalesce(v.surcharge_amount, 0) <> 0
  union all
  select 4, 'todas las cuentas · 303 calculados (filas de tax_return)', count(*)::text
    from public.tax_return t where t.form_code = '303' and t.created_at < timestamptz '2026-12-19 16:00:00+01'
) x order by o, clave;
