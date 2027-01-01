-- scripts/conta/produccion/cuentas/claude-project-thread-gfzjvx.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2130 no crea ni cambia ninguna tarea ni ningún paso. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · tareas creadas antes del 01/01/2027' clave, count(*)::text valor from public.conta_crm_tarea where creado_at < timestamptz '2027-01-01 00:00:00+01'
  union all select 2, 'tabla entera · pasos de tareas creados antes del 01/01/2027', count(*)::text from public.conta_crm_tarea_punto where creado_at < timestamptz '2027-01-01 00:00:00+01'
) t order by o, clave;
