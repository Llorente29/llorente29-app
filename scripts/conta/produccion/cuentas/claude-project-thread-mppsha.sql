-- scripts/conta/produccion/cuentas/claude-project-thread-mppsha.sql
--
-- EMB3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No cambia ninguna fila: todo tiene que salir igual. De TABLA ENTERA.
select clave, valor from (
  select 1 o, 'tabla entera · embudos del CRM' clave, count(*)::text valor from public.conta_crm_embudo
  union all select 2, 'tabla entera · pasos de embudo', count(*)::text from public.conta_crm_paso
  union all select 3, 'tabla entera · campos del CRM', count(*)::text from public.conta_crm_atributo
  union all select 4, 'tabla entera · automatizaciones (todas y encendidas)', count(*)::text || ' y ' || count(*) filter (where activa)::text from public.conta_crm_regla
  union all select 5, 'tabla entera · fichas con paso creadas antes del 23/12/2026', count(*)::text from public.conta_crm_registro r where r.creado_at < timestamptz '2026-12-23 00:00:00+01' and r.paso_id is not null
) t order by o, clave;
