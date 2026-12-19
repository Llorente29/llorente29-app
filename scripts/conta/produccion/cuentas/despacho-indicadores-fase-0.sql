-- scripts/conta/produccion/cuentas/despacho-indicadores-fase-0.sql
--
-- IND0 · Indicadores, fase 0 (1215) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1215 solo añade funciones de lectura: no se mueve nada. Se mide, por cuenta (regla 9) y con un corte fijo
-- (19/12/2026 a las 12:00 de Madrid), lo que esas funciones leen: facturas de DiezREC y cobros de GoCardless; y el
-- total de modelos de toda la base, que sale aunque las otras estén vacías.
select clave, valor from (
  select 1 o, 'cuenta ' || f.account_id || ' · facturas de DiezREC' clave, count(*)::text valor
    from public.conta_cegid_factura f where f.leido_at < timestamptz '2026-12-19 12:00:00+01' group by f.account_id
  union all
  select 2, 'cuenta ' || g.account_id || ' · cobros de GoCardless', count(*)::text
    from public.conta_gc_cobro g where g.leido_at < timestamptz '2026-12-19 12:00:00+01' group by g.account_id
  union all
  -- Total de toda la base (de todas las cuentas, a propósito): sale siempre.
  select 3, 'todas las cuentas · modelos (tax_return)', count(*)::text from public.tax_return where created_at < timestamptz '2026-12-19 12:00:00+01'
) x order by o, clave;
