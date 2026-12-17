-- scripts/conta/produccion/cuentas/ha8in7-serie-al-emitir.sql
--
-- ha8in7 · Elegir la serie al emitir · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1900 cambia conta_venta_emitir y
-- añade una función que solo lee: no escribe filas al aplicarse, así que todo esto sale igual antes y después, y con su vuelta
-- atrás. Se mide: los contadores de QBO y de la autónoma uno a uno y sus facturas no borrador (corte: 17/12 a las 20:00 Madrid).
select clave, valor from (
  -- en todas las bases (también en staging, donde QBO y la autónoma no están): lo emitido hasta el corte.
  select 0 o, 'todas las cuentas · facturas no borrador: filas' clave, count(*)::text valor
    from public.customer_invoice ci where ci.status <> 'borrador' and ci.created_at < timestamptz '2026-12-17 20:00:00+01'
  union all
  select 1, 'empresa ' || left(c.company_id::text, 8) || ' · contador serie ' || c.series_code || ' de ' || c.fiscal_year clave, c.last_number::text valor
    from public.customer_invoice_counter c
    -- quieta: los contadores solo se mueven al emitir en esas dos empresas, y su único usuario es el despacho de Julio, que
    -- lanza el ensayo y el real; la tabla no tiene fecha con la que cortar.
   where left(c.company_id::text, 8) = '58e574ec' or c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
  union all
  select 2, 'empresa ' || left(ci.company_id::text, 8) || ' · facturas no borrador: filas', count(*)::text
    from public.customer_invoice ci
   where (left(ci.company_id::text, 8) = '58e574ec' or ci.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
     and ci.status <> 'borrador' and ci.created_at < timestamptz '2026-12-17 20:00:00+01'
   group by ci.company_id
) t order by o, clave;
