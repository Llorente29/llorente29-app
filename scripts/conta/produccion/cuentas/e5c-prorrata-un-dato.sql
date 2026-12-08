-- scripts/conta/produccion/cuentas/e5c-prorrata-un-dato.sql
--
-- E5c · La prorrata en un solo dato (1500) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Por cuenta (regla 9): cuántas empresas tienen % en la columna vieja (company.vat_prorrata_pct), cuántos perfiles tienen
-- la prorrata marcada (company_tax_profile.vat_prorata) y con qué %, cuántas empresas siguen sin perfil, y cuántas
-- recibidas tienen «Prorrata I.V.A.» marcada. Antes (medido el 08/12): todo a 0 salvo los perfiles y una empresa sin perfil.
-- Después: lo mismo (la 1500 no mueve ninguna fila en producción); si alguna empresa tuviera % en la columna vieja, su
-- perfil tendría la casilla y el mismo %, y «sin cuadrar» sigue a 0.
select clave, valor from (
  select 1 o, 'cuenta ' || c.account_id || ' · empresas con % en la columna vieja' clave, count(*)::text valor
    from public.company c where c.vat_prorrata_pct is not null group by c.account_id
    -- quieta: la prorrata solo la cambia una persona en Parámetros (o en «Tus impuestos», el front de antes), y nadie la toca mientras se ensaya la tanda; si alguien la cambia a mitad, el ensayo para y se repite
  union all
  select 2, 'cuenta ' || tp.account_id || ' · perfiles con prorrata marcada', count(*)::text || ' (' || coalesce(string_agg(tp.vat_prorata_pct::text, ', ' order by tp.company_id), '') || ')'
    from public.company_tax_profile tp where tp.vat_prorata group by tp.account_id
    -- quieta: la prorrata solo la cambia una persona en Parámetros (o en «Tus impuestos», el front de antes), y nadie la toca mientras se ensaya la tanda; si alguien la cambia a mitad, el ensayo para y se repite
  union all
  select 3, 'cuenta ' || c.account_id || ' · empresas sin perfil fiscal', count(*)::text
    from public.company c where not exists (select 1 from public.company_tax_profile tp where tp.company_id = c.id) group by c.account_id
    -- quieta: la prorrata solo la cambia una persona en Parámetros (o en «Tus impuestos», el front de antes), y nadie la toca mientras se ensaya la tanda; si alguien la cambia a mitad, el ensayo para y se repite
  union all
  select 4, 'cuenta ' || si.account_id || ' · recibidas con «Prorrata I.V.A.» marcada', count(*)::text
    from public.supplier_invoice si where si.vat_prorrata group by si.account_id
    -- quieta: «Prorrata I.V.A.» de una recibida solo la marca una persona en su ficha; si alguien la marca a mitad del ensayo, para y se repite
  union all
  select 5, 'todas las cuentas · prorrata sin cuadrar (columna vieja distinta del perfil, o casilla y % que no van a la par)', count(*)::text
    from public.company c left join public.company_tax_profile tp on tp.company_id = c.id
    -- quieta: la prorrata solo la cambia una persona en Parámetros (o en «Tus impuestos», el front de antes), y nadie la toca mientras se ensaya la tanda; si alguien la cambia a mitad, el ensayo para y se repite
   where (c.vat_prorrata_pct is not null and (tp.company_id is null or not tp.vat_prorata or tp.vat_prorata_pct is distinct from c.vat_prorrata_pct))
      or (tp.company_id is not null and not ((not tp.vat_prorata and tp.vat_prorata_pct is null) or (tp.vat_prorata and tp.vat_prorata_pct is not null)))
) t order by o, clave;
