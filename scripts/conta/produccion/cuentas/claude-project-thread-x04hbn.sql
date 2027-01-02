-- scripts/conta/produccion/cuentas/claude-project-thread-x04hbn.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0800 solo añade marcas «no se debe»: lo demás queda igual. De TABLA ENTERA, con corte fijo.
select clave, valor from (
  select 1 o, 'tabla entera · clientes (party) creados antes del 01/01/2027' clave, count(*)::text valor from public.party where created_at < timestamptz '2027-01-01 00:00:00+01'
  union all select 2, 'tabla entera · cargos de GoCardless anteriores al 01/11/2026 devueltos o fallidos', count(*)::text from public.conta_gc_cobro where estado in ('failed', 'charged_back') and fecha < date '2026-11-01'
  union all select 3, 'tabla entera · deuda anterior activa apuntada', count(*)::text from public.conta_deuda_anterior where quitada_at is null and creado_at < timestamptz '2027-01-01 00:00:00+01'
) t order by o, clave;
