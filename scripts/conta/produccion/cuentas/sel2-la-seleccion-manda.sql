-- scripts/conta/produccion/cuentas/sel2-la-seleccion-manda.sql
--
-- SEL2 (2200) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2200 cambia conta_notas_emitir (de tres a cinco parámetros) y añade conta_cobro_candado. Ninguna fila se mueve al aplicarla.
select clave, valor from (
  select 1 o, 'conta_notas_emitir · sobrecargas (1 antes y después)' clave, count(*)::text valor from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_notas_emitir'
  union all
  select 2, 'conta_notas_emitir · lleva la lista y el total de SEL2 (0 antes, 1 después)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_notas_emitir' and pg_get_functiondef(p.oid) like '%p_total_cent%'
  union all
  select 3, 'conta_cobro_candado · funciones (0 antes, 1 después)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_cobro_candado'
) t order by o, clave;
