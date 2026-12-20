-- scripts/conta/produccion/cuentas/claude-project-thread-owxc9q.sql
--
-- ALT8c (1045) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Cambia conta_impuesto_303_apuntes (misma firma). Ninguna fila se mueve. Se cuentan, por cuenta (regla 9) y con un corte fijo
-- (20/12/2026 a las 10:00 de Madrid): las recibidas con algún tramo al 0 % sin cuota (no deben cambiar), los 303 guardados (tampoco), y
-- cuántas funciones hay con ese nombre (mismo número: sin sobrecargas).
select clave, valor from (
  select 1 o, 'cuenta ' || t.account_id || ' · tramos al 0 % sin cuota (filas · suma de bases)' clave, count(*)::text || ' · ' || coalesce(sum(t.base), 0)::text valor
    from public.supplier_invoice_tax t
   where coalesce(t.vat_pct, 0) = 0 and coalesce(t.vat_amount, 0) = 0 and t.created_at < timestamptz '2026-12-20 10:00:00+01' group by t.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_impuesto_303_apuntes' group by p.proname
) t order by o, clave;
