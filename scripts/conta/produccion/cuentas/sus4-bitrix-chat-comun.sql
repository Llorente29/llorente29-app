-- scripts/conta/produccion/cuentas/sus4-bitrix-chat-comun.sql
--
-- SUS4 · Chat común «Cobros» (20261218T2000) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda añade una columna
-- nula y una función: no cambia ninguna fila. Se mide que los ajustes y la cola de Bitrix24 no se mueven, en toda la base
-- (regla 9). Corte fijo: lo creado antes del 18/12/2026 a las 21:00 de Madrid.
select clave, valor from (
  select 1 o, 'toda la base (todas las cuentas) · ajustes de suspensión en Bitrix24' clave, count(*)::text valor
    from public.conta_bitrix_suspension_ajuste where cambiado_at < timestamptz '2026-12-18 21:00:00+01'
  union all
  select 2, 'toda la base (todas las cuentas) · cola de Bitrix24 por estado: ' || estado, count(*)::text
    from public.conta_bitrix_suspension_cola where creado_at < timestamptz '2026-12-18 21:00:00+01' group by estado
) t order by o, clave;
