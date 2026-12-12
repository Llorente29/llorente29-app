-- scripts/conta/produccion/cuentas/f3c1-falta-decidir.sql
--
-- F3c-1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1505 solo añade una función: las decisiones del banco no se
-- mueven. La huella va de TABLA ENTERA, dicho así (regla 9: es más fuerte; sale también con la tabla vacía, como en staging), y
-- debajo, por cuenta y empresa. Corte fijo: lo decidido antes del 12/12/2026.
select clave, valor from (
  select 0 o, 'tabla entera (todas las cuentas) · decisiones del banco' clave,
         count(*)::text || ' · ' || coalesce(md5(string_agg(company_id || clave || decision || coalesce(concepto, '') || coalesce(cliente::text, ''), '|' order by company_id, clave)), 'vacía') valor
    from public.conta_banco_decision where at < timestamptz '2026-12-12 00:00:00+01'
  union all
  select 1, 'cuenta ' || account_id || ' · empresa ' || company_id || ' · decisiones del banco',
         count(*)::text || ' · ' || md5(string_agg(clave || decision || coalesce(concepto, '') || coalesce(cliente::text, ''), '|' order by clave))
    from public.conta_banco_decision where at < timestamptz '2026-12-12 00:00:00+01' group by account_id, company_id
) x order by o, clave;
