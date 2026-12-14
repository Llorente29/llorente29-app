-- scripts/conta/produccion/cuentas/fp2c-textos-aviso.sql
--
-- FP2c · Textos del aviso (1230) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1230 no cambia filas: añade una columna que admite nulos y una función. Se mide que el recobro no se mueve: por
-- cuenta (regla 9), los ajustes de recobro, los avisos apuntados y los recibos paradas. Corte: antes del 14/12/2026 00:00 Madrid.
select clave, valor from (
  select 1 o, 'cuenta ' || a.account_id || ' · ajustes de recobro' clave, count(*)::text valor
    from public.conta_recobro_ajuste a where a.cambiado_at < timestamptz '2026-12-14 00:00:00+01' group by a.account_id
  union all
  select 2, 'cuenta ' || v.account_id || ' · avisos de recobro', count(*)::text
    from public.conta_recobro_aviso v group by v.account_id
  union all
  select 3, 'cuenta ' || p.account_id || ' · recobros parados', count(*)::text
    from public.conta_recobro_parada p group by p.account_id
) t order by o, clave;
