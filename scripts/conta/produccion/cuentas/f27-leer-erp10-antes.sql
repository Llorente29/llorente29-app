-- scripts/conta/produccion/cuentas/f27-leer-erp10-antes.sql
--
-- F27 · Antes de emitir, Sumied vuelve a leer ERP10 (1400 y 1401) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Ni la 1400 ni la 1401 cambian filas al aplicarse: se mide que no se mueve nada de lo que tocan corregir y emitir, por
-- cuenta (regla 9): las facturas de venta por serie (las rectificativas, en la «R» o en la «2»), las empresas conectadas con
-- la facturación de ERP10 (lo leído de ella no: se reescribe cada vez que alguien emite). Corte fijo: lo creado antes del 10/12/2026 a las 14:30 de Madrid.
-- La medición del encargo (por serie: último en ERP10, en Sumied y lo que falta) va en el PR, con su consulta.
select clave, valor from (
  select 1 o, 'cuenta ' || i.account_id || ' · facturas de venta · ' || i.doc_type || ' · serie ' || i.series_code clave, count(*)::text valor
    from public.customer_invoice i where i.created_at < timestamptz '2026-12-10 14:30:00+01' group by i.account_id, i.doc_type, i.series_code
  union all
  select 2, 'cuenta ' || ac.account_id || ' · empresas conectadas con la facturación de ERP10', count(*)::text
    from public.account_connector ac join public.connector c on c.id = ac.connector_id
   where c.code = 'diezrec' and ac.scope = 'company' and ac.created_at < timestamptz '2026-12-10 14:30:00+01' group by ac.account_id
) t order by o, clave;
