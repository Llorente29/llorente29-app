-- scripts/conta/produccion/cuentas/claude-project-thread-ygm108.sql
--
-- SIM1 y SUB1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No cambia ninguna fila: todo tiene que salir igual. De TABLA ENTERA, con corte fijo de fecha.
-- Las tres últimas dicen cuántos clientes hay para el simulacro y a cuántos se les puede buscar subvención (regla 31: la población real).
select clave, valor from (
  select 1 o, 'tabla entera · notificaciones apuntadas antes del 30/12/2026' clave, count(*)::text valor from public.conta_cyn_notificacion where creado_at < timestamptz '2026-12-30 00:00:00+01'
  union all select 2, 'tabla entera · facturas recibidas creadas antes del 30/12/2026', count(*)::text from public.supplier_invoice where created_at < timestamptz '2026-12-30 00:00:00+01'
  union all select 3, 'tabla entera · tareas del CRM creadas antes del 30/12/2026', count(*)::text from public.conta_crm_tarea where creado_at < timestamptz '2026-12-30 00:00:00+01'
  union all select 4, 'tabla entera · clientes dados de alta en el CRM antes del 30/12/2026', count(distinct party_id)::text from public.conta_crm_registro where party_id is not null and creado_at < timestamptz '2026-12-30 00:00:00+01'
  union all select 5, 'tabla entera · empresas con contabilidad y cliente antes del 30/12/2026', count(*)::text from public.conta_despacho_empresa where party_id is not null and creado_en < timestamptz '2026-12-30 00:00:00+01'
  union all select 6, 'tabla entera · clientes con modelos apuntados antes del 30/12/2026', count(distinct party_id)::text from public.conta_crm_cliente_modelo where creado_at < timestamptz '2026-12-30 00:00:00+01'
) t order by o, clave;
