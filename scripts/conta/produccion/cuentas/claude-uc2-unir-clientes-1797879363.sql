-- scripts/conta/produccion/cuentas/claude-uc2-unir-clientes-1797879363.sql
--
-- UC2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Por despacho (regla 9): sus filas del despacho y cuántas tienen
-- ficha del CRM, sus clientes del CRM, sus fichas (party), sus papeles de cliente y sus notas de sistema. La 1910 las mueve
-- a propósito (enlaza y crea); la tanda y su vuelta atrás tienen que dejarlas como antes. Con un corte fijo (21/12/2026 a
-- las 20:20 de Madrid, antes del ensayo): lo que otro proceso escriba a mitad no lo mueve (#241). Lo que crea la tanda es
-- posterior al corte: se ve en el registro de la unión, que la tanda crea y su vuelta atrás quita.
select clave, valor from (
  select 1 o, 'cuenta ' || a.id || ' · filas del despacho' clave, (select count(*) from public.conta_despacho_empresa e where e.account_id = a.id and e.creado_en < timestamptz '2026-12-21 20:20:00+01')::text valor
    from public.accounts a where a.tax_advisor_since is not null and a.deleted_at is null and a.created_at < timestamptz '2026-12-21 20:20:00+01'
  union all
  select 2, 'cuenta ' || a.id || ' · filas del despacho con ficha del CRM', (select count(*) from public.conta_despacho_empresa e where e.account_id = a.id and e.party_id is not null and e.creado_en < timestamptz '2026-12-21 20:20:00+01')::text
    from public.accounts a where a.tax_advisor_since is not null and a.deleted_at is null and a.created_at < timestamptz '2026-12-21 20:20:00+01'
  union all
  select 3, 'cuenta ' || a.id || ' · clientes del CRM', (select count(*) from public.conta_crm_cliente_estado s where s.account_id = a.id and exists (select 1 from public.party p where p.id = s.party_id and p.created_at < timestamptz '2026-12-21 20:20:00+01'))::text
    from public.accounts a where a.tax_advisor_since is not null and a.deleted_at is null and a.created_at < timestamptz '2026-12-21 20:20:00+01'
  union all
  select 4, 'cuenta ' || a.id || ' · fichas (party)', (select count(*) from public.party p where p.account_id = a.id and p.created_at < timestamptz '2026-12-21 20:20:00+01')::text
    from public.accounts a where a.tax_advisor_since is not null and a.deleted_at is null and a.created_at < timestamptz '2026-12-21 20:20:00+01'
  union all
  select 5, 'cuenta ' || a.id || ' · papeles de cliente', (select count(*) from public.party_role r where r.account_id = a.id and r.role = 'customer' and r.created_at < timestamptz '2026-12-21 20:20:00+01')::text
    from public.accounts a where a.tax_advisor_since is not null and a.deleted_at is null and a.created_at < timestamptz '2026-12-21 20:20:00+01'
  union all
  select 6, 'cuenta ' || a.id || ' · notas de sistema del CRM', (select count(*) from public.conta_crm_cliente_nota n where n.account_id = a.id and n.tipo = 'sistema' and n.creado_at < timestamptz '2026-12-21 20:20:00+01')::text
    from public.accounts a where a.tax_advisor_since is not null and a.deleted_at is null and a.created_at < timestamptz '2026-12-21 20:20:00+01'
  union all
  select 7, 'registro de la unión (filas)', case when to_regclass('public.conta_union_cliente_log') is null then 'no existe'
                                                  else (xpath('//n/text()', query_to_xml('select count(*) as n from public.conta_union_cliente_log', false, false, '')))[1]::text end
) x order by o, clave;
