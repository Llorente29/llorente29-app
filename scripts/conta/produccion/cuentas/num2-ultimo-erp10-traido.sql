-- scripts/conta/produccion/cuentas/num2-ultimo-erp10-traido.sql
--
-- NUM2 · Lo último de ERP10 con lo traído · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0500 cambia una función
-- interna (_conta_qbo_ultimo_cegid) y no escribe filas: todo esto tiene que salir igual antes y después, y con su vuelta atrás.
-- Se mide: los contadores de la autónoma uno a uno, sus facturas emitidas (corte: 16/12 a las 6:00 Madrid) y las emitidas
-- traídas de ERP10 de todas las cuentas (mismo corte).
select clave, valor from (
  select 0 o, 'todas las cuentas · emitidas traídas de ERP10: filas' clave, count(*)::text valor
    from public.conta_estimacion_emitida e where e.creado_en < timestamptz '2026-12-16 06:00:00+01'
  union all
  -- quieta: los contadores de la autónoma solo se mueven al emitir en su empresa, y su único usuario es el despacho de Julio,
  -- que lanza el ensayo y el real; la tabla no tiene fecha con la que cortar.
  select 1, 'autónoma dc43e21d · contador serie ' || c.series_code || ' de ' || c.fiscal_year, c.last_number::text
    from public.customer_invoice_counter c where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
  union all
  select 2, 'autónoma dc43e21d · facturas no borrador: filas', count(*)::text
    from public.customer_invoice ci
   where ci.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and ci.status <> 'borrador'
     and ci.created_at < timestamptz '2026-12-16 06:00:00+01'
) t order by o, clave;
