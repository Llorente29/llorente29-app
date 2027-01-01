-- scripts/conta/produccion/cuentas/claude-project-thread-wno3xh.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2000 no crea ni cambia ninguna tarea, conversación ni cartera. De TABLA ENTERA, con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · tareas creadas antes del 01/01/2027' clave, count(*)::text valor from public.conta_crm_tarea where creado_at < timestamptz '2027-01-01 00:00:00+01'
  union all select 2, 'tabla entera · conversaciones creadas antes del 01/01/2027', count(*)::text from public.conta_crm_canal_conversacion where creado_at < timestamptz '2027-01-01 00:00:00+01'
) t order by o, clave;
