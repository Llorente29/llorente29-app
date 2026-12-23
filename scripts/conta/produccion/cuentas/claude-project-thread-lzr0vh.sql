-- scripts/conta/produccion/cuentas/claude-project-thread-lzr0vh.sql
--
-- BTAR · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0045 no cambia ninguna fila: se mide que las tareas, sus
-- mensajes y los avisos de antes del 21/12 siguen siendo los mismos.
select clave, valor from (
  select 1 o, 'tareas de antes del 21/12' clave, count(*) valor from public.conta_crm_tarea where creado_at < '2026-12-21T00:00:00+01:00'
  union all select 2, 'mensajes de antes del 21/12', count(*) from public.conta_crm_comentario where creado_at < '2026-12-21T00:00:00+01:00'
  union all select 3, 'avisos de antes del 21/12', count(*) from public.conta_crm_aviso where creado_at < '2026-12-21T00:00:00+01:00'
) x order by o;
