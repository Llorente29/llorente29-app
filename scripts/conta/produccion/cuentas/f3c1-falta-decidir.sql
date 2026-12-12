-- scripts/conta/produccion/cuentas/f3c1-falta-decidir.sql
--
-- F3c-1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1505 solo añade una función: las decisiones del banco no se
-- mueven. Por cuenta y empresa (regla 9): cuántas decisiones hay y su huella. Corte fijo: lo decidido antes del 12/12/2026.
select 'cuenta ' || account_id || ' · empresa ' || company_id || ' · decisiones del banco' clave,
       count(*)::text || ' · ' || md5(string_agg(clave || decision || coalesce(concepto, '') || coalesce(cliente::text, ''), '|' order by clave)) valor
  from public.conta_banco_decision where at < timestamptz '2026-12-12 00:00:00+01' group by account_id, company_id order by 1;
