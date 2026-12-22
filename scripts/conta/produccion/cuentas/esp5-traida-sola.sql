-- scripts/conta/produccion/cuentas/esp5-traida-sola.sql
--
-- ESP5 (2230) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2230 añade tres tablas vacías, funciones y dos crons, y cambia las dos funciones del botón: no rellena ni toca filas. Lo que ese botón
-- escribe (lo traído de ERP10: asientos, cargas y facturas) no debe moverse al aplicarla (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · asientos traídos de ERP10' as clave, count(j.id)::text as valor
  from public.accounts c left join public.journal_entry j on j.account_id = c.id and j.external_program = 'ERP10' and j.created_at < timestamptz '2026-12-22 12:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · cargas de lo nuevo', count(r.id)::text
  from public.accounts c left join public.import_run r on r.account_id = c.id and r.kind = 'carga' and r.finished_at < timestamptz '2026-12-22 12:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · emitidas traídas', count(i.id)::text
  from public.accounts c left join public.customer_invoice i on i.account_id = c.id and i.origin = 'traida' and i.created_at < timestamptz '2026-12-22 12:00:00+01' group by c.id
union all
select 'cuenta ' || c.id || ' · recibidas traídas', count(i.id)::text
  from public.accounts c left join public.supplier_invoice i on i.account_id = c.id and i.source = 'traida' and i.created_at < timestamptz '2026-12-22 12:00:00+01' group by c.id
order by 1;
