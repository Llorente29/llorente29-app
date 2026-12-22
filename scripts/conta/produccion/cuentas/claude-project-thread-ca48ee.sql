-- scripts/conta/produccion/cuentas/claude-project-thread-ca48ee.sql
--
-- PRUEBA DE DÍA DEL ALTA EN BLOQUE (1400) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Ningún lote ni ítem se mueve al aplicarla.
select clave, valor from (
  -- quieta: el alta en bloque solo corre de 00:00 a 02:45 de Madrid; la prueba empieza 10 minutos después de aplicarse
  select 1 o, 'todas las cuentas · ítems del alta en bloque · ' || i.estado clave, count(*)::text valor from public.conta_alta_bloque_item i group by i.estado
  union all
  -- quieta: un lote solo cambia de estado de noche, o si un administrador lo crea, lo anula o lo sigue a mano
  select 2, 'todas las cuentas · lotes del alta en bloque · ' || b.estado, count(*)::text from public.conta_alta_bloque b group by b.estado
  union all
  select 3, 'funciones ' || p.proname, count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('conta_alta_bloque_reservar', 'conta_alta_bloque_despertar') group by p.proname
) t order by o, clave;
