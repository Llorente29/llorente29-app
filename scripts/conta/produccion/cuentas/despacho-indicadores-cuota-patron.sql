-- scripts/conta/produccion/cuentas/despacho-indicadores-cuota-patron.sql
--
-- INDCP · La cuota de los indicadores por ficha o patrón (2115) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2115 solo cambia funciones de lectura: no se mueve nada. Se mide, por cuenta (regla 9) y con un corte fijo
-- (19/12/2026 a las 12:00 de Madrid), lo que esas funciones leen: facturas de DiezREC, fichas con conceptos y facturas
-- emitidas desde Sumied; y el total de facturas de Sumied emitidas de toda la base, que sale aunque las otras estén vacías.
select clave, valor from (
  select 1 o, 'cuenta ' || f.account_id || ' · facturas de DiezREC' clave, count(*)::text valor
    from public.conta_cegid_factura f where f.leido_at < timestamptz '2026-12-19 12:00:00+01' group by f.account_id
  union all
  select 2, 'cuenta ' || c.account_id || ' · fichas de DiezREC con conceptos', count(*)::text
    from public.conta_cegid_cliente c where c.conceptos is not null and c.leido_at < timestamptz '2026-12-19 12:00:00+01' group by c.account_id
  union all
  select 3, 'cuenta ' || e.account_id || ' · facturas emitidas desde Sumied', count(*)::text
    from public.conta_factura_sumied_emitida e where e.emitida_at < timestamptz '2026-12-19 12:00:00+01' group by e.account_id
  union all
  -- Total de toda la base (de todas las cuentas, a propósito): sale siempre.
  select 4, 'todas las cuentas · facturas emitidas desde Sumied', count(*)::text
    from public.conta_factura_sumied_emitida where emitida_at < timestamptz '2026-12-19 12:00:00+01'
) x order by o, clave;
