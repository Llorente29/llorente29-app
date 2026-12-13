-- scripts/conta/produccion/cuentas/aut1-regimen-libros.sql
--
-- AUT1 · El régimen y los libros de los autónomos · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 0745 añade
-- columnas que admiten nulos, tablas y funciones nuevas; la 0746 pone el régimen de UNA empresa (la de la autónoma). Se
-- mide que no se mueve nada más: el perfil fiscal de todas las empresas (sin la columna nueva), sus actividades (sin las
-- columnas nuevas) y, de la autónoma, sus asientos y sus subcuentas, que NO se borran. Siempre una fila con todas las
-- cuentas juntas (huella de tabla entera, regla 9) y una por cuenta.
select clave, valor from (
  select 0 o, null::uuid account_id, 'todas las cuentas · perfil fiscal: filas · huella (sin tax_regime)' clave,
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', p.company_id, p.account_id, p.chart_kind, p.account_digits, p.vat_scheme_code, p.tax_forms::text, p.vat_period), ';' order by p.company_id)), 12), 'ninguna') valor
    -- quieta: el perfil fiscal solo lo cambia una persona desde la ficha de la empresa (9 filas); en la ventana del ensayo
    -- no lo escribe ningún proceso, y no tiene created_at para cortar.
    from public.company_tax_profile p
  union all
  select 0, null, 'todas las cuentas · actividades: filas · huella (sin las columnas del AUT1)',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', a.id, a.company_id, a.kind, a.iae_code, a.description, a.is_main, a.ended_on), ';' order by a.id)), 12), 'ninguna')
    from public.company_activity a where a.created_at < timestamptz '2026-12-13 08:00:00+01'
  union all
  select 1, p.account_id, 'cuenta ' || p.account_id || ' · empresas por régimen de ERP10 (sin poner = plan general)',
         string_agg(r || ' ' || n, ', ' order by r)
    -- quieta: el perfil fiscal solo lo cambia una persona desde la ficha de la empresa; no tiene created_at para cortar.
    from (select account_id, coalesce(to_jsonb(x) ->> 'tax_regime', 'sin poner') r, count(*) n from public.company_tax_profile x group by 1, 2) p
   group by p.account_id
  union all
  select 2, 'f4e8032d-510a-4e57-914c-4b67732d8655', 'la autónoma · asientos (no se borran)',
         count(*)::text from public.journal_entry where created_at < timestamptz '2026-12-13 08:00:00+01' and account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
  union all
  select 2, 'f4e8032d-510a-4e57-914c-4b67732d8655', 'la autónoma · facturas emitidas (no se tocan)',
         count(*) || ' · ' || coalesce(sum(total), 0)::text from public.customer_invoice where created_at < timestamptz '2026-12-13 08:00:00+01' and account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
) t order by o, account_id, clave;
