-- scripts/conta/produccion/cuentas/claude-project-thread-8ev2e9.sql
--
-- LCN1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade una fila al catálogo de conectores: los de
-- antes (otro código) no se mueven.
select clave, valor from (
  select 1 o, 'conectores · los de antes' clave, count(*)::text valor from public.connector where code <> 'erp10_laboral'
) t order by o, clave;
