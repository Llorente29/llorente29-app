-- scripts/conta/produccion/cuentas/claude-uc1-lectura-union-1797868962.sql
--
-- UC1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1610 solo da SELECT a conta_lectura en tres tablas: no se
-- mueve ninguna fila. Se cuenta, por despacho (regla 9), lo que esas tablas tienen, con un corte fijo (21/12/2026 a las
-- 17:00 de Madrid), y si conta_lectura puede leerlas (0 antes, 1 después; 0 en staging, sin el rol).
select clave, valor from (
  select 1 o, 'cuenta ' || e.account_id || ' · empresas del despacho' clave, count(*)::text valor
    from public.conta_despacho_empresa e where e.creado_en < timestamptz '2026-12-21 17:00:00+01' group by e.account_id
  union all
  select 2, 'cuenta ' || x.account_id || ' · clientes del CRM', count(*)::text
    from public.conta_crm_cliente_estado x join public.party p on p.id = x.party_id
   where p.created_at < timestamptz '2026-12-21 17:00:00+01' group by x.account_id
  union all
  select 3, 'conta_lectura lee ' || t, (case when exists (select 1 from pg_roles where rolname = 'conta_lectura')
                                             and has_table_privilege('conta_lectura', 'public.' || t, 'select') then 1 else 0 end)::text
    from unnest(array['conta_despacho_empresa', 'conta_crm_cliente_estado', 'conta_crm_fuente']) t
) x order by o, clave;
