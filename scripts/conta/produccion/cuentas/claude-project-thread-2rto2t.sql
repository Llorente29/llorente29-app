-- scripts/conta/produccion/cuentas/claude-project-thread-2rto2t.sql
--
-- ALT7c2 · Alta en bloque, la noche (2100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2100 solo añade dos funciones (conta_alta_bloque_despertar, conta_alta_bloque_revisar_cuadre) y dos cron. Ninguna tabla ni fila se mueve.
-- Se cuenta, por cuenta (regla 9): los lotes y los ítems del alta en bloque (no debe cambiar: ahora mismo no hay ninguno), y cuántos cron hay con esos nombres.
select clave, valor from (
  select 1 o, 'cuenta ' || b.account_id || ' · lotes (total · abiertos)' clave, count(*)::text || ' · ' || count(*) filter (where b.estado in ('esperando', 'en_marcha', 'frenado'))::text valor
    from public.conta_alta_bloque b group by b.account_id        -- quieta: solo un administrador crea lotes y la pantalla aún no existe (ALT7d)
  union all
  select 2, 'todas las cuentas · ítems por estado ' || i.estado, count(*)::text from public.conta_alta_bloque_item i group by i.estado        -- quieta: solo se escribe con un lote, y no hay ninguno
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_alta_bloque_despertar', 'conta_alta_bloque_revisar_cuadre') group by p.proname
) t order by o, clave;
