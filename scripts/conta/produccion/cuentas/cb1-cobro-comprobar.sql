-- scripts/conta/produccion/cuentas/cb1-cobro-comprobar.sql
--
-- CB1 (1130) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1130 añade tres funciones de lectura (conta_cobro_comprobar, conta_cobro_comprobar_ficha y su cálculo). Ninguna fila ni tabla se mueve.
select clave, valor from (
  select 1 o, 'funciones ' || p.proname clave, count(*)::text valor from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_cobro_comprobar', 'conta_cobro_comprobar_ficha', '_conta_cobro_comprobar_filas') group by p.proname   -- 0 antes, 1 después
  union all
  select 2, 'conta_recibo · filas', count(*)::text from public.conta_recibo   -- quieta: la 1130 no escribe
  union all
  select 3, 'conta_linea · filas', count(*)::text from public.conta_linea where created_at < timestamptz '2026-12-19 11:30:00+00'   -- corte fijo: la 1130 no escribe
) t order by o, clave;
