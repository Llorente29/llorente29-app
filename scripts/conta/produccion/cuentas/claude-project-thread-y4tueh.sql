-- scripts/conta/produccion/cuentas/claude-project-thread-y4tueh.sql
--
-- NIF1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda no escribe en ninguna fila: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · fichas de empresa creadas antes del 31/12/2026' clave, count(*)::text valor from public.company where created_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 2, 'tabla entera · N.I.F. distintos de esas fichas', count(distinct public._conta_nif_clave(tax_id))::text from public.company where created_at < timestamptz '2026-12-31 00:00:00+01'
  union all select 3, 'tabla entera · empresas enlazadas a un despacho antes del 31/12/2026', count(*)::text from public.conta_despacho_empresa where creado_en < timestamptz '2026-12-31 00:00:00+01' and company_id is not null
  union all select 4, 'tabla entera · cuotas de Sumied creadas antes del 31/12/2026', count(*)::text from public.conta_linea where created_at < timestamptz '2026-12-31 00:00:00+01'
) t order by o, clave;
