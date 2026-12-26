-- scripts/conta/produccion/cuentas/claude-project-thread-150p72.sql
--
-- Precio por meses y estado confirmado · SOLO LEE. Solo recuentos (T11). La tanda no escribe en ninguna tabla: las cuotas y lo que
-- suman sus importes puestos no se mueven.
select clave, valor from (
  select 1 o, 'cuotas de los clientes' clave, count(*)::text valor from public.conta_linea where tipo = 'cuota'
  union all select 2, 'suma de los importes puestos en ellas', coalesce(sum(importe_propio), 0)::text from public.conta_linea where tipo = 'cuota'
  union all select 3, 'filas de lo que tiene cada cliente (la vista)', count(*)::text from public.conta_consulta_asignacion
  union all select 4, 'clientes activos según Nexo', count(*)::text from public.conta_crm_cliente_estado where estado = 'activo'
) t order by o;
