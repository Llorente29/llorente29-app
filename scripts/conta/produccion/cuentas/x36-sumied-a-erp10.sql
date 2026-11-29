-- scripts/conta/produccion/cuentas/x36-sumied-a-erp10.sql
--
-- X36 · La contabilidad de noviembre de QBO, de Sumied a ERP10 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1955 añade una tabla, dos columnas que admiten nulos y siete funciones, y cambia el freno de la salida y su
-- recuento: no escribe en ninguna fila (lo que prepara lo prepara una persona con el botón). Se mide que no se mueve
-- nada: los asientos, los cobros apuntados en las facturas, los ajustes de la gestoría y lo frenado de la salida; por
-- cuenta (regla 9), y siempre una fila con todas las cuentas juntas. Corte fijo: lo creado antes del 29/11/2026 a las
-- 21:00 de Madrid.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · asientos: filas · huella (estado, origen, número)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', e.account_id, e.id, e.status, e.source_type, e.number), ';' order by e.account_id, e.id)), 12), 'ninguna') valor
    from public.journal_entry e where e.created_at < timestamptz '2026-11-29 21:00:00+01'
  union all
  select 0, null, 'todas las cuentas · cobros de facturas: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', p.account_id, p.id, p.invoice_id, p.amount, p.entry_id), ';' order by p.account_id, p.id)), 12), 'ninguna')
    from public.customer_invoice_payment p where p.created_at < timestamptz '2026-11-29 21:00:00+01'
  union all
  select 0, null, 'todas las cuentas · ajustes de la gestoría: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', a.company_id, a.cuenta_banco, a.cuenta_plataforma, a.factura_sumied_desde), ';' order by a.company_id)), 12), 'ninguna')
    from public.conta_gestoria_ajustes a where a.updated_at < timestamptz '2026-11-29 21:00:00+01'
  union all
  select 0, null, 'todas las cuentas · «Las facturas las emite Cegid» encendido: empresas',
         count(*) filter (where f.encendido)::text from public.conta_erp10_facturas_fuera f where f.cambiado_en < timestamptz '2026-11-29 21:00:00+01'
  union all
  select 1, e.account_id, 'cuenta ' || e.account_id || ' · asientos validados del mes que la salida frena',
         count(*) filter (where public._conta_erp10_factura_frenada(e.company_id, e.id))::text
    from public.journal_entry e
   where e.status = 'validado' and e.entry_date >= date '2026-11-01' and e.created_at < timestamptz '2026-11-29 21:00:00+01'
   group by e.account_id
) t order by o, account_id, clave;
