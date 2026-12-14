-- scripts/conta/produccion/cuentas/num1-contadores-erp10.sql
--
-- NUM1 · Contadores y números de ERP10 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1348 sube dos contadores de la
-- autónoma (serie 1 → 632, serie 2 → 19, 2026); la 1349 añade un disparador y tres funciones y cambia conta_venta_emitir (no
-- escribe filas al aplicarse). Se mide: los contadores de la autónoma uno a uno (los que cambian, con la tanda; y como antes,
-- con su vuelta atrás), las emitidas traídas de ERP10 de todas las cuentas y las facturas de la autónoma, con el corte de las
-- 14:15 del 14/12 (W06). Los contadores de las demás empresas no se miden: cualquiera que emita los mueve a mitad del ensayo.
select clave, valor from (
  select 0 o, 'todas las cuentas · emitidas traídas de ERP10: filas' clave, count(*)::text valor
    from public.conta_estimacion_emitida e where e.creado_en < timestamptz '2026-12-14 14:15:00+01'
  union all
  -- quieta: los contadores de la autónoma solo se mueven al emitir en su empresa, y su único usuario es el despacho de Julio,
  -- que lanza el ensayo y el real; la tabla no tiene fecha con la que cortar.
  select 1, 'autónoma dc43e21d · contador serie ' || c.series_code || ' de ' || c.fiscal_year, c.last_number::text
    from public.customer_invoice_counter c where c.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
  union all
  select 2, 'autónoma dc43e21d · facturas no borrador: filas · mayor número por serie',
         count(*) || ' · ' || coalesce(string_agg(distinct x.series_code || '=' || x.mx, ', '), 'ninguna')
    from public.customer_invoice ci
    left join (select series_code, max(number) mx from public.customer_invoice
                where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and status <> 'borrador'
                  and created_at < timestamptz '2026-12-14 14:15:00+01' group by 1) x on x.series_code = ci.series_code
   where ci.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and ci.status <> 'borrador'
     and ci.created_at < timestamptz '2026-12-14 14:15:00+01'
) t order by o, clave;
