-- scripts/conta/produccion/cuentas/cb2-control-en-revisar.sql
--
-- CB2 (1330) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1330 cambia conta_notas_emitir y añade conta_cobro_dejar_fuera. Ninguna fila se mueve al aplicarla.
select clave, valor from (
  select 1 o, 'conta_cobro_dejar_fuera · funciones' clave, count(*)::text valor from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_cobro_dejar_fuera'   -- 0 antes, 1 después
  union all
  select 2, 'conta_notas_emitir · lleva el freno de CB2 (1 = sí)', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'conta_notas_emitir' and pg_get_functiondef(p.oid) like '%v_frenan%'   -- 0 antes, 1 después
  union all
  select 3, 'conta_recibo · filas', count(*)::text from public.conta_recibo   -- quieta
  union all
  select 4, 'conta_recibo · con número', count(*)::text from public.conta_recibo where numero is not null   -- quieta
) t order by o, clave;
