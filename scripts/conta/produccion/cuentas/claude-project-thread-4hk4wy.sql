-- scripts/conta/produccion/cuentas/claude-project-thread-4hk4wy.sql
--
-- TIEMPOS · SOLO LEE. Solo recuentos (T11). La tanda no escribe en ninguna tabla: cambia el cuerpo de compras_mirar (mismo resultado,
-- mira primero a los proveedores con compras abiertas). Antes y después tienen que dar lo mismo.
select clave, valor from (
  select 1 o, 'proveedores vivos' clave, count(*)::text valor from public.supplier where archived_at is null
  union all
  select 2, 'recepciones confirmadas', count(*)::text from public.goods_receipt where status = 'confirmado'
  union all
  select 3, 'caminos con pregunta abierta', count(*)::text from public.goods_receipt_path where question is not null and question is distinct from question_closed
) t order by o;
