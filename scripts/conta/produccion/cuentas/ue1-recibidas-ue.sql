-- scripts/conta/produccion/cuentas/ue1-recibidas-ue.sql
--
-- UE1 · Proveedores de la UE y sus recibidas (2050) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Por cuenta (regla 9; también las que tienen cero), con corte fijo: lo de antes del 17/12/2026 a las 21:00 de Madrid.
-- La 2050 corrige las fichas con NIF-IVA de otro país de la UE y país ES (4 el 17/12) y pone como intracomunitarias
-- autoliquidadas las recibidas de autónomos que esperan (5 el 17/12); deshacerla las deja como estaban.
select 'cuenta ' || c.id || ' · proveedores con NIF-IVA de la UE y país ES' as clave, count(s.id)::text as valor
  from public.accounts c
  left join public.supplier s on s.account_id = c.id and s.created_at < timestamptz '2026-12-17 21:00:00+01'
   and upper(regexp_replace(coalesce(s.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) ~ '^(AT|BE|BG|CY|CZ|DE|DK|EE|EL|GR|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK)[0-9A-Z]{2,13}$'
   and coalesce(nullif(btrim(s.country_code), ''), 'ES') = 'ES'
 group by c.id
union all
select 'cuenta ' || c.id || ' · recibidas intracomunitarias de servicios', count(si.id)::text
  from public.accounts c
  left join public.supplier_invoice si on si.account_id = c.id and si.created_at < timestamptz '2026-12-17 21:00:00+01' and si.vat_operation = 'intra_servicios'
 group by c.id
union all
select 'cuenta ' || c.id || ' · recibidas: suma de bases e IVA', coalesce(sum(si.tax_base_total), 0)::text || ' / ' || coalesce(sum(si.tax_total), 0)::text
  from public.accounts c
  left join public.supplier_invoice si on si.account_id = c.id and si.created_at < timestamptz '2026-12-17 21:00:00+01'
 group by c.id
 order by 1;
