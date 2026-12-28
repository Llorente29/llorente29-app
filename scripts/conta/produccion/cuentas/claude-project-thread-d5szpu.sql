-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- ALT9 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE: ni el semáforo ni los lotes pierden o ganan filas.
select clave, valor from (
  select 1 o, 'todas las cuentas · códigos del semáforo' clave, count(*)::text valor from public.conta_semaforo_autonomo s where s.creado_en < timestamptz '2026-12-28 22:00:00+01'
  union all
  select 2, 'todas las cuentas · ítems del alta en bloque', count(*)::text from public.conta_alta_bloque_item i where i.creado_en < timestamptz '2026-12-28 22:00:00+01'
  union all
  select 3, 'todas las cuentas · lotes del alta en bloque', count(*)::text from public.conta_alta_bloque b where b.creado_en < timestamptz '2026-12-28 22:00:00+01'
  union all
  select 4, 'funciones ' || p.proname, count(*)::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_alta_bloque_crear', 'conta_semaforo_guardar_lectura') group by p.proname
) t order by o, clave;
