-- scripts/conta/produccion/cuentas/claude-project-thread-vu0t25.sql
--
-- ALT8d (1100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Cambia conta_estimacion_traer_erp10 (misma firma). Ninguna fila se mueve. Se cuentan, por cuenta (regla 9), las filas de lo traído
-- de ERP10 por como (no deben cambiar), y cuántas funciones hay con ese nombre (una: sin sobrecargas).
select clave, valor from (
  select 1 o, 'cuenta ' || k.account_id || ' · traídas recibidas · ' || k.como clave, count(*)::text valor
    from public.conta_estimacion_erp10 k where k.tipo = 'recibida' and k.traida_en < timestamptz '2026-12-20 10:00:00+01' group by k.account_id, k.como
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_estimacion_traer_erp10' group by p.proname
) t order by o, clave;
