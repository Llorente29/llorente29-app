-- scripts/conta/produccion/cuentas/claude-project-thread-in0ax3.sql
--
-- AVI1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Cambia 3 funciones y añade 1 columna, 1 tabla y 1 fila de pausa.
select clave, valor from (
  -- quieta: solo la cambia la tanda
  select 1 o, 'columna avisado_en (0 → 1)' clave, count(*)::text valor from information_schema.columns
   where table_schema = 'public' and table_name = 'conta_alta_bloque_item' and column_name = 'avisado_en'
  union all
  -- quieta: solo la cambia la tanda
  select 2, 'tabla aviso_pausado (0 → 1)', count(*)::text from pg_class c where c.relnamespace = 'public'::regnamespace and c.relname = 'aviso_pausado'
  union all
  -- quieta: solo la cambia la tanda
  select 3, 'tipos en pausa (0 → 1)', case when to_regclass('public.aviso_pausado') is null then '0'
    else (xpath('//n/text()', query_to_xml('select count(*) n from public.aviso_pausado', false, true, '')))[1]::text end
) q order by o;
