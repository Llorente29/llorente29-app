-- scripts/conta/produccion/cuentas/claude-project-thread-1aspf2.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2130 no toca ninguna conversación ni mensaje. Con corte fijo de fecha.
select clave, valor from (
  select 1 o, 'tabla entera · conversaciones creadas antes del 01/01/2027' clave, count(*)::text valor from public.conta_crm_canal_conversacion where creado_at < timestamptz '2027-01-01 00:00:00+01'
  union all select 2, 'tabla entera · mensajes creados antes del 01/01/2027', count(*)::text from public.conta_crm_canal_mensaje where momento_at < timestamptz '2027-01-01 00:00:00+01'
) t order by o, clave;
