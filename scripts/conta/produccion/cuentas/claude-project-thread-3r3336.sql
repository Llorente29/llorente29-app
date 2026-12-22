-- scripts/conta/produccion/cuentas/claude-project-thread-3r3336.sql
--
-- TRE1 (1300) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Cambia conta_estimacion_traer_erp10 (misma firma). Ninguna fila se mueve. Se cuentan, por cuenta (regla 9), las recibidas traídas de
-- ERP10 hasta el 22/12 por cómo entraron (no deben cambiar), las de Sumied que comparten dos claves de ERP10 (3, de antes de ALT8d: se
-- quedan como están) y cuántas funciones hay con ese nombre (una: sin sobrecargas).
select clave, valor from (
  select 1 o, 'cuenta ' || k.account_id || ' · traídas recibidas · ' || k.como clave, count(*)::text valor
    from public.conta_estimacion_erp10 k where k.tipo = 'recibida' and k.traida_en < timestamptz '2026-12-22 23:00:00+01' group by k.account_id, k.como
  union all
  select 2, 'cuenta ' || t.account_id || ' · recibidas de Sumied con dos claves de ERP10', count(*)::text
    from (select k.account_id, k.documento_id from public.conta_estimacion_erp10 k where k.tipo = 'recibida' and k.traida_en < timestamptz '2026-12-22 23:00:00+01' group by 1, 2 having count(*) > 1) t group by t.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_estimacion_traer_erp10' group by p.proname
) t order by o, clave;
