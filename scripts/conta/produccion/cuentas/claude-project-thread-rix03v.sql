-- scripts/conta/produccion/cuentas/claude-project-thread-rix03v.sql
--
-- UC3 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2100 reemplaza una función y no cambia ninguna fila: se mide
-- que las filas del despacho no se mueven. Por despacho (regla 9) y con corte fijo (21/12/2026 a las 20:45 de Madrid).
-- El estado del CRM no se cuenta aquí: lo recalcula su motor cada 10 minutos y movería la cuenta sin ser la tanda.
select clave, valor from (
  select 1 o, 'cuenta ' || a.id || ' · filas del despacho' clave, (select count(*) from public.conta_despacho_empresa e where e.account_id = a.id and e.creado_en < timestamptz '2026-12-21 20:45:00+01')::text valor
    from public.accounts a where a.tax_advisor_since is not null and a.deleted_at is null and a.created_at < timestamptz '2026-12-21 20:45:00+01'
  union all
  select 2, 'cuenta ' || a.id || ' · filas que solo están en el CRM', (select count(*) from public.conta_despacho_empresa e where e.account_id = a.id and e.company_id is null and e.erp10 is null and e.party_id is not null and e.creado_en < timestamptz '2026-12-21 20:45:00+01')::text
    from public.accounts a where a.tax_advisor_since is not null and a.deleted_at is null and a.created_at < timestamptz '2026-12-21 20:45:00+01'
) x order by o, clave;
