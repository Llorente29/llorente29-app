-- scripts/conta/produccion/cuentas/alt6-cuadre-sin-libro.sql
--
-- ALT6 (1700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1700 cambia dos funciones de lectura (conta_erp10_cuadre_pendientes y conta_erp10_cuadre_por_cuadrar). Ninguna tabla ni fila se mueve.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · empresas' clave, count(*)::text valor
    from public.company c where c.created_at < timestamptz '2026-12-19 17:00:00+00' group by c.account_id
  union all
  select 2, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_erp10_cuadre_pendientes', 'conta_erp10_cuadre_por_cuadrar') group by p.proname
) t order by o, clave;
