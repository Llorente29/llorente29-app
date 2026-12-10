-- scripts/conta/produccion/cuentas/k14f-cobro-paga-factura.sql
--
-- K14f · Si el cobro ya tiene factura, paga esa factura (2329, 2330 y 2331) · LO QUE CUENTA LA TANDA, antes y después.
-- SOLO LEE. La 2329 y la 2330 no tocan filas. La 2331 cambia dos entradas de QBO: una cuota menos pagada por el banco
-- (de las cuotas pagadas por el banco de QBO, una menos) y dos entradas con factura. Por empresa (regla 9).
-- Corte fijo: lo calculado antes del 10/12/2026 a las 23:00 de Madrid (lo de después lo rehace el motor cada noche).
select clave, valor from (
  -- Siempre hay una fila de cada (también en una base sin cobros del banco): las de todas las empresas juntas.
  select 0 o, 'todas las empresas · entradas casadas / cuotas pagadas por el banco / cobro del mes (€)' clave,
         (select count(*) from public.conta_banco_cobro b where b.estado = 'casado' and b.calculado_en < timestamptz '2026-12-10 23:00:00+01')::text || ' / '
         || (select count(*) from public.conta_banco_cobro_recibo r join public.conta_banco_cobro b on b.movement_id = r.movement_id
              where b.calculado_en < timestamptz '2026-12-10 23:00:00+01')::text || ' / '
         || coalesce((select sum(b.cobro) from public.conta_banco_cobro b where b.estado = 'casado' and b.calculado_en < timestamptz '2026-12-10 23:00:00+01'), 0)::text valor
  union all
  select 1, 'empresa ' || b.company_id || ' · entradas del banco casadas', count(*)::text
    from public.conta_banco_cobro b where b.estado = 'casado' and b.calculado_en < timestamptz '2026-12-10 23:00:00+01' group by b.company_id
  union all
  select 2, 'empresa ' || r.company_id || ' · cuotas pagadas por el banco', count(*)::text
    from public.conta_banco_cobro_recibo r join public.conta_banco_cobro b on b.movement_id = r.movement_id
   where b.calculado_en < timestamptz '2026-12-10 23:00:00+01' group by r.company_id
  union all
  select 3, 'empresa ' || b.company_id || ' · cobro del mes de las casadas (€)', sum(b.cobro)::text
    from public.conta_banco_cobro b where b.estado = 'casado' and b.calculado_en < timestamptz '2026-12-10 23:00:00+01' group by b.company_id
) t order by o, clave;
