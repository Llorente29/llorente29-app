-- scripts/conta/produccion/cuentas/f27-leer-erp10-antes.sql
--
-- F27 · Antes de emitir, Sumied vuelve a leer ERP10 (1400 y 1401) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La medición del encargo (regla 31), la misma consulta a los dos lados: por empresa conectada con la facturación de ERP10
-- (conector diezrec, por cuenta: regla 9) y por serie del ejercicio de hoy, el último número en ERP10 (lo leído entero y lo
-- leído antes de emitir), el último en Sumied (lo emitido aquí, «2», y lo traído de ERP10, «20262») y cuántos números de
-- ERP10 faltan en Sumied. Y lo que la tanda no debe mover: cuántas rectificativas hay en la «R» y en la «2», y los contadores.
-- Ni la 1400 ni la 1401 cambian filas al aplicarse. Sin nombres ni NIF (T11).
with e as (
  select ac.account_id, ac.company_id from public.account_connector ac join public.connector c on c.id = ac.connector_id
   where c.code = 'diezrec' and ac.scope = 'company' and coalesce(btrim(ac.external_account_id), '') <> ''),
a as (select extract(year from (now() at time zone 'Europe/Madrid'))::int anio),
s as (
  select e.account_id, e.company_id, x.serie from e, a,
         lateral (select f.serie from public.conta_cegid_factura f where f.company_id = e.company_id and f.account_id = e.account_id and f.ejercicio = a.anio
                  union select l.serie from public.conta_cegid_serie_leida l where l.company_id = e.company_id and l.account_id = e.account_id and l.ejercicio = a.anio) x),
m as (
  select s.*, greatest(
           coalesce((select max(f.codigo) from public.conta_cegid_factura f, a where f.company_id = s.company_id and f.account_id = s.account_id and f.ejercicio = a.anio and f.serie = s.serie), 0),
           coalesce((select l.ultimo from public.conta_cegid_serie_leida l, a where l.company_id = s.company_id and l.account_id = s.account_id and l.ejercicio = a.anio and l.serie = s.serie), 0)) erp10,
         coalesce((select max(i.number) from public.customer_invoice i, a where i.company_id = s.company_id and i.account_id = s.account_id and i.fiscal_year = a.anio
                     and i.series_code in (s.serie, a.anio::text || s.serie) and i.status <> 'borrador'), 0) sumied
    from s)
select clave, valor from (
  select 1 o, 'empresa ' || m.company_id || ' · serie ' || m.serie || ' · último en ERP10 / en Sumied / faltan' clave,
         m.erp10 || ' / ' || m.sumied || ' / ' || greatest(m.erp10 - m.sumied, 0) valor from m
  union all
  select 2, 'cuenta ' || i.account_id || ' · rectificativas en la serie ' || i.series_code, count(*)::text
    from public.customer_invoice i where i.doc_type = 'rectificativa' and i.series_code in ('R', '2') group by i.account_id, i.series_code
  union all
  select 3, 'todas las cuentas · contadores de numeración', count(*)::text from public.customer_invoice_counter
) t order by o, clave;
