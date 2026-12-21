-- scripts/conta/produccion/cuentas/claude-project-thread-9wg07y.sql
--
-- LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Cambia una función y un check; ninguna fila se mueve. Se cuentan los lotes y los ítems
-- creados antes de un corte fijo y cuántas funciones hay con ese nombre (una: nada de sobrecargas).
select clave, valor from (
  select 1 o, 'todas las cuentas · lotes del alta en bloque' clave, count(*)::text valor from public.conta_alta_bloque b where b.creado_en < timestamptz '2026-12-21 23:45:00+01'
  union all
  select 2, 'todas las cuentas · ítems del alta en bloque', count(*)::text from public.conta_alta_bloque_item i where i.creado_en < timestamptz '2026-12-21 23:45:00+01'
  union all
  select 3, 'todas las cuentas · funciones conta_alta_bloque_crear', count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_alta_bloque_crear'
) t order by o;
