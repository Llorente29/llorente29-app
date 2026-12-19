-- scripts/conta/produccion/cuentas/claude-project-thread-uedych.sql
--
-- IND-C1 · La cuota de los indicadores desde conta_linea (2130) · LO QUE LEE LA TANDA, antes y después. SOLO LEE.
-- Por cuenta (regla 9): las cuotas de Sumied de tipo cuota que la función va a leer, y los códigos de cliente con ficha.
select clave, valor from (
  select 1 o, 'cuenta ' || l.account_id || ' · cuotas de Sumied (conta_linea, tipo cuota)' clave, count(*)::text valor
    from public.conta_linea l where l.tipo = 'cuota' and l.created_at < timestamptz '2026-12-19 22:00:00+01' group by l.account_id
  union all
  select 2, 'cuenta ' || k.account_id || ' · fichas con código de cliente', count(*)::text
    from public.conta_cobro_cliente k where k.codigo_cliente is not null and k.updated_at < timestamptz '2026-12-19 22:00:00+01' group by k.account_id
  union all
  select 3, 'cuenta ' || e.account_id || ' · facturas emitidas desde Sumied', count(*)::text
    from public.conta_factura_sumied_emitida e where e.emitida_at < timestamptz '2026-12-19 22:00:00+01' group by e.account_id
  union all
  select 4, 'todas las cuentas · cuotas de Sumied', count(*)::text from public.conta_linea where tipo = 'cuota' and created_at < timestamptz '2026-12-19 22:00:00+01'
) x order by o, clave;
