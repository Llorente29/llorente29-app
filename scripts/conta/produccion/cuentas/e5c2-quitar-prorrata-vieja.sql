-- scripts/conta/produccion/cuentas/e5c2-quitar-prorrata-vieja.sql
--
-- E5c-2 · Borrar la columna vieja de la prorrata (1510) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, y no nombra
-- la columna que se borra (después no existe). Por cuenta (regla 9): perfiles con la prorrata marcada y su %, y recibidas
-- con «Prorrata I.V.A.» marcada; y si existen la columna y la función. Antes y después, lo mismo salvo las dos últimas.
select clave, valor from (
  select 1 o, 'cuenta ' || tp.account_id || ' · perfiles con prorrata marcada' clave, count(*)::text || ' (' || string_agg(tp.vat_prorata_pct::text, ', ' order by tp.company_id) || ')' valor
    from public.company_tax_profile tp where tp.vat_prorata group by tp.account_id
    -- quieta: la prorrata solo la cambia una persona en Parámetros (o en «Tus impuestos», el front de antes), y nadie la toca mientras se ensaya la tanda; si alguien la cambia a mitad, el ensayo para y se repite
  union all
  select 2, 'cuenta ' || si.account_id || ' · recibidas con «Prorrata I.V.A.» marcada', count(*)::text
    from public.supplier_invoice si where si.vat_prorrata group by si.account_id
    -- quieta: «Prorrata I.V.A.» de una recibida solo la marca una persona en su ficha; si alguien la marca a mitad del ensayo, para y se repite
  union all
  select 3, 'existe company.vat_prorrata_pct', (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'company' and column_name = 'vat_prorrata_pct'))::text
  union all
  select 4, 'existe conta_empresa_prorrata', (to_regprocedure('public.conta_empresa_prorrata(uuid,numeric)') is not null)::text
) t order by o, clave;
