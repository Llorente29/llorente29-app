-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn.sql
--
-- EMC1 · Las emitidas de QBO (q) y de la autónoma (a) frente a los gastos de cada cliente. SOLO LEE. Solo recuentos (T11).
-- Las filas son siempre las mismas y en el mismo orden (el registro del run solo da la posición): por emisor, 21, solo de las que tienen PDF.
-- «La tiene»: el mismo número, o el mismo importe con tres días de margen (la cuota se repite cada mes: con más margen casaría con la de otro).
with emi as materialized (
  select case i.company_id when '58e574ec-012a-4483-9f5b-3501cc023ba4' then 'q' else 'a' end e, i.id, i.account_id cuenta, i.company_id emisora, i.party_id, i.issue_date f, i.total, i.pdf_path, i.entry_id, i.doc_type,
         i.number, i.number_text,
         regexp_replace(coalesce(public.conta_nif_normal(i.customer->>'nif'), ''), '^ES(?=[A-Z0-9]{9}$)', '') nif
    from public.customer_invoice i
   where i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and i.status = 'emitida'),
emp as materialized (
  select c.id, c.account_id, c.is_active, regexp_replace(public.conta_nif_normal(c.tax_id), '^ES(?=[A-Z0-9]{9}$)', '') nif,
         coalesce(l.modo, 'plan_general') modo, coalesce(z.encendida, false) enc, coalesce(z.recibidas_solas, false) solas, z.desde
    from public.company c left join public.conta_erp10_libro_ingresos l on l.company_id = c.id left join public.conta_erp10_salida_empresa z on z.company_id = c.id
   where length(public.conta_nif_normal(c.tax_id)) >= 8),
-- La empresa del cliente: por la ficha del despacho y, si no, por el N.I.F. si solo hay una.
cas as materialized (
  select i.*, d.company_id por_ficha, n.id por_nif, n.cuantas, coalesce(d.company_id, case when n.cuantas = 1 then n.id end) cli
    from emi i
    left join lateral (select x.company_id from public.conta_despacho_empresa x where x.party_id = i.party_id and x.company_id is not null limit 1) d on true
    left join lateral (select (array_agg(p.id))[1] id, count(*) cuantas from emp p where p.nif = i.nif and i.nif <> '') n on true),
emisores as (select c.id, regexp_replace(public.conta_nif_normal(c.tax_id), '^ES(?=[A-Z0-9]{9}$)', '') nif from public.company c where c.id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')),
-- Lo que el cliente ya tiene de ese emisor: en Compras o en su libro de IVA.
tiene as materialized (
  select 'c' d, s.company_id, em.id emisora, s.invoice_date f, abs(s.grand_total) total, s.raw_document_url is not null pdf, s.invoice_number num, s.id
    from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
    join emisores em on em.nif = regexp_replace(public.conta_nif_normal(coalesce(s.issuer_tax_id, p.tax_id)), '^ES(?=[A-Z0-9]{9}$)', '')
   where s.company_id in (select cli from cas) and s.discarded_at is null and s.status not in ('anulada', 'descartada')
  union all
  select 'l', v.company_id, em.id, v.issue_date, abs(sum(v.tax_base + case when v.reverse_charge then 0 else v.tax_amount end - coalesce(v.withholding_amount, 0))), false, max(coalesce(v.received_number, v.number)), v.entry_id
    from public.vat_book_entry v join emisores em on em.nif = regexp_replace(public.conta_nif_normal(v.counterpart_tax_id), '^ES(?=[A-Z0-9]{9}$)', '')
   where v.company_id in (select cli from cas) and v.book = 'received' and v.voided_at is null group by v.company_id, em.id, v.issue_date, v.entry_id),
fin as materialized (
  select c.*, e.modo, e.enc, e.solas, e.desde, e.is_active activa, e.account_id cuenta_cli, e.nif nif_cli,
         exists (select 1 from tiene t where t.d = 'c' and t.company_id = c.cli and t.emisora = c.emisora and abs(t.total - abs(c.total)) <= 0.02 and t.f between c.f - 3 and c.f + 3) en_compras,
         exists (select 1 from tiene t where t.d = 'c' and t.pdf and t.company_id = c.cli and t.emisora = c.emisora and abs(t.total - abs(c.total)) <= 0.02 and t.f between c.f - 3 and c.f + 3) en_compras_pdf,
         exists (select 1 from tiene t where t.d = 'l' and t.company_id = c.cli and t.emisora = c.emisora and abs(t.total - abs(c.total)) <= 0.02 and t.f between c.f - 3 and c.f + 3) en_libro,
         exists (select 1 from tiene t where t.company_id = c.cli and t.emisora = c.emisora and regexp_replace(coalesce(t.num, ''), '^.*[^0-9]|^0+', '', 'g') = c.number::text and extract(year from t.f) = extract(year from c.f)) por_numero,
         (select x.codigo is not null from public.conta_despacho_empresa x where x.party_id = c.party_id limit 1) con_codigo,
         (select x.tax_regime from public.company_tax_profile x where x.company_id = c.cli limit 1) reg, extract(year from c.f)::int a, extract(quarter from c.f)::int t
    from cas c left join emp e on e.id = c.cli),
lados(e) as (values ('q'), ('a'))
select clave, valor from (
  select l.e e, 1 k, l.e || ' · con PDF' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and true)::text valor from lados l
  union all
  select l.e e, 2 k, l.e || ' · empresa en Sumied' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null)::text valor from lados l
  union all
  select l.e e, 3 k, l.e || ' · en Compras con PDF' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and en_compras_pdf)::text valor from lados l
  union all
  select l.e e, 4 k, l.e || ' · en Compras sin PDF' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and (en_compras or por_numero) and not en_compras_pdf)::text valor from lados l
  union all
  select l.e e, 5 k, l.e || ' · solo en el libro' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not (en_compras or por_numero) and en_libro)::text valor from lados l
  union all
  select l.e e, 6 k, l.e || ' · faltan' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not en_compras and not en_libro and not por_numero)::text valor from lados l
  union all
  select l.e e, 7 k, l.e || ' · faltan · clientes' clave, (select count(distinct cli) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not en_compras and not en_libro and not por_numero)::text valor from lados l
  union all
  select l.e e, 8 k, l.e || ' · faltan · sociedad (NIF A-W)' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not en_compras and not en_libro and not por_numero and nif_cli ~ '^[A-HJ-NP-SUVW]')::text valor from lados l
  union all
  select l.e e, 9 k, l.e || ' · faltan · persona' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not en_compras and not en_libro and not por_numero and nif_cli !~ '^[A-HJ-NP-SUVW]')::text valor from lados l
  union all
  select l.e e, 10 k, l.e || ' · faltan · régimen: sin decir' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not en_compras and not en_libro and not por_numero and reg is null)::text valor from lados l
  union all
  select l.e e, 11 k, l.e || ' · faltan · salida encendida' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not en_compras and not en_libro and not por_numero and enc)::text valor from lados l
  union all
  select l.e e, 12 k, l.e || ' · faltan · empresa de otra cuenta' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not en_compras and not en_libro and not por_numero and cuenta_cli <> cuenta)::text valor from lados l
  union all
  select l.e e, 13 k, l.e || ' · faltan · empresa inactiva' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not en_compras and not en_libro and not por_numero and not activa)::text valor from lados l
  union all
  select l.e e, 14 k, l.e || ' · sin empresa · con código' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is null and con_codigo)::text valor from lados l
  union all
  select l.e e, 15 k, l.e || ' · sin empresa · sin código' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is null and con_codigo is false)::text valor from lados l
  union all
  select l.e e, 16 k, l.e || ' · sin empresa · fuera de la lista' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is null and con_codigo is null)::text valor from lados l
  union all
  select l.e e, 17 k, l.e || ' · sin empresa · sociedad' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is null and nif ~ '^[A-HJ-NP-SUVW]')::text valor from lados l
  union all
  select l.e e, 18 k, l.e || ' · sin empresa · persona' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is null and nif <> '' and nif !~ '^[A-HJ-NP-SUVW]')::text valor from lados l
  union all
  select l.e e, 19 k, l.e || ' · sin empresa · con código · clientes' clave, (select count(distinct party_id) from fin where fin.e = l.e and pdf_path is not null and cli is null and con_codigo)::text valor from lados l
  union all
  select l.e e, 20 k, l.e || ' · sin empresa · sin NIF' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is null and nif = '')::text valor from lados l
  union all
  select l.e e, 21 k, l.e || ' · faltan · empresa con algo traído de ERP10' clave, (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is not null and not en_compras and not en_libro and not por_numero and exists (select 1 from public.supplier_invoice s where s.company_id = cli and s.source = 'traida'))::text valor from lados l
) x order by e, k;
