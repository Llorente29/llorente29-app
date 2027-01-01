-- scripts/conta/produccion/cuentas/claude-project-thread-b8ucmc.sql
--
-- AUT2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda no escribe en ninguna fila: todo tiene que salir igual. Con corte fijo: las que nadie ha tocado desde las 12:00 UTC del 01/01/2027.
select clave, valor from (
  select 1 o, 'empresas con ajuste de compras' clave, count(*)::text valor from public.company_purchase_setting where updated_at < timestamptz '2027-01-01 12:00:00+00'
  union all select 2, 'empresas que contabilizan solas', count(*)::text from public.company_purchase_setting where post_safe_invoices and updated_at < timestamptz '2027-01-01 12:00:00+00'
  union all select 3, 'empresas que reciben la mercancía', count(*)::text from public.company_purchase_setting where receives_goods and updated_at < timestamptz '2027-01-01 12:00:00+00'
  union all select 4, 'huella de lo que hace cada una', md5(coalesce(string_agg(company_id::text || post_safe_invoices::text || receives_goods::text, ',' order by company_id), '')) from public.company_purchase_setting where updated_at < timestamptz '2027-01-01 12:00:00+00'
) t order by o, clave;
