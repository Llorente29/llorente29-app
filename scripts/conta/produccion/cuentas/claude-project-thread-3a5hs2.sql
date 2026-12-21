-- scripts/conta/produccion/cuentas/claude-project-thread-3a5hs2.sql
--
-- PREV2 (2000) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2000 añade una tabla vacía, dos funciones y un disparador, y cambia
-- conta_qbo_solo_como (la vuelta sola de QBO, con sus llaves apagadas). Ninguna fila se mueve al aplicarla.
select clave, valor from (
  select 1 o, 'conta_cobro_fuera_mes · tabla' clave, count(*)::text valor from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relname = 'conta_cobro_fuera_mes'   -- 0 antes, 1 después
  union all
  select 2, 'conta_previsto_dejar_fuera y conta_previsto_volver_incluir · funciones', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_previsto_dejar_fuera', 'conta_previsto_volver_incluir')   -- 0 antes, 2 después
  union all
  select 3, 'conta_qbo_solo_como · lleva lo dejado fuera de PREV2 (1 = sí)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_qbo_solo_como' and pg_get_functiondef(p.oid) like '%conta_cobro_fuera_mes%'   -- 0 antes, 1 después
  union all
  select 4, 'conta_recibo · disparador conta_recibo_fuera_mes', count(*)::text from pg_trigger g
   where g.tgrelid = 'public.conta_recibo'::regclass and g.tgname = 'conta_recibo_fuera_mes' and not g.tgisinternal   -- 0 antes, 1 después
  union all
  select 5, 'conta_recibo · filas (no cambian)', count(*)::text from public.conta_recibo
) t order by o, clave;
