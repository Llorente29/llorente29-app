-- AVI1 · Avisar a quien se incluye en cualquier proceso · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: 21/12/2026 a las 22:00 de Madrid. La tanda no mueve ninguna fila: ni avisos, ni correos, ni tareas, ni responsables.
select clave, valor from (
  select 1 o, 'avisos dados' clave, count(*)::text valor from public.conta_crm_aviso where creado_at < timestamptz '2026-12-21 22:00:00+01'
  union all
  select 2, 'correos en la cola', count(*)::text from public.conta_crm_correo_cola where creado_at < timestamptz '2026-12-21 22:00:00+01'
  union all
  select 3, 'personas en tareas', count(*)::text from public.conta_crm_tarea_persona where at < timestamptz '2026-12-21 22:00:00+01'
  union all
  select 4, 'responsables de clientes', count(*)::text from public.conta_crm_cliente_responsable where creado_at < timestamptz '2026-12-21 22:00:00+01'
) x order by o, clave;
