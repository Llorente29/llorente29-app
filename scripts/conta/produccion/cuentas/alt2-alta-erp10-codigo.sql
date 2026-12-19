-- scripts/conta/produccion/cuentas/alt2-alta-erp10-codigo.sql
--
-- ALT2 (0100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0100 añade una función (conta_alta_erp10_codigo). Ninguna empresa, perfil, actividad, conexión ni salida se mueve: nadie la llama aún (ALT3).
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · empresas' clave, count(*)::text valor
    from public.company c where c.created_at < timestamptz '2026-12-19 01:00:00+00' group by c.account_id   -- quieta: corte fijo; la 0100 no crea ninguna
  union all
  select 2, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_alta_erp10_codigo' group by p.proname   -- 0 antes, 1 después
) t order by o, clave;
