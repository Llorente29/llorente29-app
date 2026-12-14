-- scripts/conta/produccion/cuentas/num1-contadores-erp10.sql
--
-- NUM1 · Contadores y números de ERP10 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1348 sube dos contadores de la
-- autónoma (serie 1 → 632, serie 2 → 19, 2026); la 1349 añade un disparador y tres funciones y cambia conta_venta_emitir (no
-- escribe filas al aplicarse). Se mide: los contadores de la autónoma uno a uno (los que cambian, con la tanda; y como antes,
-- con su vuelta atrás), una huella de todos los contadores de todas las empresas (regla 9: de tabla entera, dicho), las
-- emitidas traídas de ERP10 y las facturas emitidas de la autónoma.
select clave, valor from (
  select 0 o, 'todas las empresas · contadores de facturas: filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', c.company_id, c.series_code, c.fiscal_year, c.last_number), ';'
           order by c.company_id, c.series_code, c.fiscal_year)), 12), 'ninguna') valor
    from public.customer_invoice_counter c
  union all
  select 1, 'todas las empresas · emitidas traídas de ERP10: filas', count(*)::text from public.conta_estimacion_emitida
  union all
  select 2, 'autónoma dc43e21d · contador serie ' || c.series_code || ' de ' || c.fiscal_year, c.last_number::text
    from public.customer_invoice_counter c where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
  union all
  select 3, 'autónoma dc43e21d · facturas no borrador: filas · mayor número por serie',
         count(*) || ' · ' || coalesce(string_agg(distinct x.series_code || '=' || x.mx, ', '), 'ninguna')
    from public.customer_invoice ci
    left join (select series_code, max(number) mx from public.customer_invoice
                where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and status <> 'borrador' group by 1) x on x.series_code = ci.series_code
   where ci.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and ci.status <> 'borrador'
) t order by o, clave;
