-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn-2027.sql
--
-- EMC6 · SOLO LEE. Hasta cuándo pasan las emitidas de cada emisor del despacho a sus clientes. Sin nombres ni N.I.F. (T11).
select clave, valor from (
  -- quieta: solo la cambia una tanda, una fila por emisor
  select 1 n, 'emisores que pasan sus facturas' clave, count(*)::text valor from public.conta_emisor_a_clientes
  union all
  -- quieta: solo la cambia una tanda, una fila por emisor
  select 2, 'última fecha que pasa', to_char(max(hasta), 'YYYYMMDD') from public.conta_emisor_a_clientes
  union all
  -- quieta: solo la cambia una tanda, una fila por emisor
  select 3, 'la que acaba antes', to_char(min(hasta), 'YYYYMMDD') from public.conta_emisor_a_clientes
) t order by n;
