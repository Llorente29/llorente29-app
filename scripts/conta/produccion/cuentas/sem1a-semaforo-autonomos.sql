-- scripts/conta/produccion/cuentas/sem1a-semaforo-autonomos.sql
--
-- SEM1a (1200) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1200 añade tres tablas y siete funciones del semáforo. Ninguna empresa, perfil ni fila existente se mueve.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · empresas' clave, count(*)::text valor
    from public.company c where c.created_at < timestamptz '2026-12-19 12:00:00+00' group by c.account_id   -- quieta: corte fijo; la 1200 no crea ninguna
  union all
  select 2, 'todas las cuentas · tablas ' || c.relname, count(*)::text from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname like 'conta\_semaforo\_%' group by c.relname   -- 0 antes, 1 cada una después
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname like '%conta\_semaforo\_%' group by p.proname   -- 0 antes, 1 cada una después
) t order by o, clave;
