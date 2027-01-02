-- scripts/conta/produccion/cuentas/claude-project-thread-x04hbn.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0400 no toca ninguna fila. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · clientes (party) creados antes del 01/01/2027' clave, count(*)::text valor from public.party where created_at < timestamptz '2027-01-01 00:00:00+01'
  union all select 2, 'tabla entera · entradas del banco casadas antes del 01/01/2027', count(*)::text from public.conta_banco_cobro where estado = 'casado' and fecha < date '2027-01-01'
) t order by o, clave;
