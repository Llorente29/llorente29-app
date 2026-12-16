-- scripts/conta/produccion/cuentas/ret1-clientes-retienen.sql
--
-- RET1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1050 solo escribe customer_fiscal.withholding_rate_id de los
-- clientes de la autónoma (dc43e21d…) que son entidad por su NIF, autónomos en su ficha o se les facturó con retención en Cegid
-- en 2026: 169 el 16/12 10:40, que pasan de sin retención a la de profesionales (15 %). Se mide que no se mueve nada más: las
-- fichas fiscales sin la columna de la retención (todas las cuentas juntas, dicho: regla 9) y las de las demás retenciones.
select clave, valor from (
  select 0 o, 'todas las cuentas · fichas fiscales de clientes (sin la retención ni updated_at): filas · huella' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', f.party_id, f.account_id, f.legal_name, f.entity_kind, f.country_code, f.equivalence_surcharge, f.payment_method, f.payment_terms_days, f.iban, f.email), ';' order by f.party_id)), 12), 'ninguna') valor
    from public.customer_fiscal f where f.created_at < timestamptz '2026-12-16 10:40:00+01'
  union all
  select 1, 'todas las cuentas · fichas con una retención que no es la de profesionales: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(f.party_id || '|' || f.withholding_rate_id, ';' order by f.party_id)), 12), 'ninguna')
    from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
   where w.code is distinct from 'profesional' and f.created_at < timestamptz '2026-12-16 10:40:00+01'
  union all
  select 2, 'cuenta f4e8032d… · clientes de la autónoma con la retención de profesionales en su ficha (la 1050: 0 → 169; la 1310, +2)',
         count(*)::text
    from public.conta_cobro_cliente cc join public.customer_fiscal f on f.party_id = cc.party_id and f.account_id = cc.account_id
    join public.withholding_rate w on w.id = f.withholding_rate_id
   where cc.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and w.code = 'profesional'
     and f.created_at < timestamptz '2026-12-16 10:40:00+01' -- quieta: withholding_rate es el catálogo del sistema y conta_cobro_cliente solo da el código del cliente; la ficha, con su corte
  union all
  select 3, 'todas las cuentas · fichas con la retención de profesionales fuera de los clientes de la autónoma',
         count(*)::text
    from public.customer_fiscal f join public.withholding_rate w on w.id = f.withholding_rate_id
   where w.code = 'profesional' and f.created_at < timestamptz '2026-12-16 10:40:00+01' -- quieta: withholding_rate es el catálogo del sistema; conta_cobro_cliente solo decide de qué empresa es
     and not exists (select 1 from public.conta_cobro_cliente cc where cc.party_id = f.party_id and cc.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
) t order by o, clave;
