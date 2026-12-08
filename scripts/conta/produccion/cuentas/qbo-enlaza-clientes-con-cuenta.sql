-- scripts/conta/produccion/cuentas/qbo-enlaza-clientes-con-cuenta.sql
--
-- QBO · Clientes enlazados a su cuenta en Sumied · LO QUE CUENTA LA TANDA de la 0200, antes y después. SOLO LEE.
--   1. Clientes de «Asesoría QBO» enlazados a su cuenta en Sumied: 0 → 4.
--   2. Los cuatro de la tanda: huella (cliente → cuenta): cambia.
--   3. Clientes enlazados en cuentas que no son demo, en toda la base: 0 → 4.
--   4. Clientes de «Asesoría QBO» (filas): no cambia.
select clave, valor from (
  select 1 o, 'QBO · clientes enlazados a su cuenta en Sumied' clave,
    -- quieta: el enlace no lo pone ninguna pantalla ni la lectura del CRM; solo esta tanda (y la preparación de la demo, en cuentas demo)
    (select count(*)::text from public.conta_gestoria_cliente
      where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and cuenta_propia_account_id is not null) valor
  union all select 2, 'QBO · los cuatro de la tanda: huella (cliente → cuenta)',
    -- quieta: el enlace no lo pone ninguna pantalla ni la lectura del CRM; solo esta tanda
    (select count(*) || ' · ' || left(md5(string_agg(g.party_id || '>' || coalesce(g.cuenta_propia_account_id::text, '-'), ';' order by g.party_id)), 12)
       from public.conta_gestoria_cliente g
      where g.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
        and g.party_id in ('07cc7a86-a84e-4f7e-b7fc-144388ee3bda', '9b4521be-0bfa-4145-8d45-0b6d9310aac2',
                           '4ed0dea6-46bc-44f7-b0cc-a9bc384b8b9e', 'e4b4dbcf-576d-449e-bee1-a2dac2835435'))
  union all select 3, 'todas las cuentas que no son demo · clientes enlazados',
    -- quieta: el enlace no lo pone ninguna pantalla ni la lectura del CRM; solo esta tanda (la demo, aparte)
    (select count(*)::text from public.conta_gestoria_cliente g join public.accounts a on a.id = g.account_id
      where g.cuenta_propia_account_id is not null and a.is_demo is not true)
  union all select 4, 'QBO · clientes del despacho (filas)',
    (select count(*)::text from public.conta_gestoria_cliente
      where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and created_at < timestamptz '2026-12-08 12:00:00+01')
) q order by o;
