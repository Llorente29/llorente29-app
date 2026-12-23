-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn.sql
--
-- EMC1 · Las emitidas de QBO (q) y de la autónoma (a) frente a los gastos de cada cliente. SOLO LEE. Solo recuentos (T11).
-- Las filas son siempre las mismas y en el mismo orden (el registro del run solo da la posición): por emisor y trimestre de 2026, 9; por
-- emisor, las sueltas; y por emisor, régimen, salida y estado, lo que falta.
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
  select c.*, e.modo, e.enc, e.solas, e.desde, e.is_active activa, e.account_id cuenta_cli,
         exists (select 1 from tiene t where t.d = 'c' and t.company_id = c.cli and t.emisora = c.emisora and abs(t.total - abs(c.total)) <= 0.02 and t.f between c.f - 7 and c.f + 31) en_compras,
         exists (select 1 from tiene t where t.d = 'c' and t.pdf and t.company_id = c.cli and t.emisora = c.emisora and abs(t.total - abs(c.total)) <= 0.02 and t.f between c.f - 7 and c.f + 31) en_compras_pdf,
         exists (select 1 from tiene t where t.d = 'l' and t.company_id = c.cli and t.emisora = c.emisora and abs(t.total - abs(c.total)) <= 0.02 and t.f between c.f - 7 and c.f + 31) en_libro,
         exists (select 1 from tiene t where t.company_id = c.cli and t.emisora = c.emisora and regexp_replace(coalesce(t.num, ''), '^.*[^0-9]|^0+', '', 'g') = c.number::text and extract(year from t.f) = extract(year from c.f)) por_numero,
         extract(year from c.f)::int a, extract(quarter from c.f)::int t
    from cas c left join emp e on e.id = c.cli),
lados(e) as (values ('q'), ('a'))
select clave, valor from (
  select 1 o, l.e e, q.t t, 1 k, l.e || ' · 2026 T' || q.t || ' · emitidas' clave, (count(*) filter (where fin.id is not null and true))::text valor from lados l cross join generate_series(1, 4) q(t) left join fin on fin.e = l.e and fin.a = 2026 and fin.t = q.t group by l.e, q.t
  union all
  select 1 o, l.e e, q.t t, 2 k, l.e || ' · 2026 T' || q.t || ' · con PDF' clave, (count(*) filter (where fin.id is not null and pdf_path is not null))::text valor from lados l cross join generate_series(1, 4) q(t) left join fin on fin.e = l.e and fin.a = 2026 and fin.t = q.t group by l.e, q.t
  union all
  select 1 o, l.e e, q.t t, 3 k, l.e || ' · 2026 T' || q.t || ' · con la empresa del cliente en Sumied' clave, (count(*) filter (where fin.id is not null and cli is not null))::text valor from lados l cross join generate_series(1, 4) q(t) left join fin on fin.e = l.e and fin.a = 2026 and fin.t = q.t group by l.e, q.t
  union all
  select 1 o, l.e e, q.t t, 4 k, l.e || ' · 2026 T' || q.t || ' · clientes con empresa' clave, (count(distinct cli))::text valor from lados l cross join generate_series(1, 4) q(t) left join fin on fin.e = l.e and fin.a = 2026 and fin.t = q.t group by l.e, q.t
  union all
  select 1 o, l.e e, q.t t, 5 k, l.e || ' · 2026 T' || q.t || ' · ya en Compras' clave, (count(*) filter (where fin.id is not null and en_compras))::text valor from lados l cross join generate_series(1, 4) q(t) left join fin on fin.e = l.e and fin.a = 2026 and fin.t = q.t group by l.e, q.t
  union all
  select 1 o, l.e e, q.t t, 6 k, l.e || ' · 2026 T' || q.t || ' · en Compras con PDF' clave, (count(*) filter (where fin.id is not null and en_compras_pdf))::text valor from lados l cross join generate_series(1, 4) q(t) left join fin on fin.e = l.e and fin.a = 2026 and fin.t = q.t group by l.e, q.t
  union all
  select 1 o, l.e e, q.t t, 7 k, l.e || ' · 2026 T' || q.t || ' · en su libro' clave, (count(*) filter (where fin.id is not null and en_libro))::text valor from lados l cross join generate_series(1, 4) q(t) left join fin on fin.e = l.e and fin.a = 2026 and fin.t = q.t group by l.e, q.t
  union all
  select 1 o, l.e e, q.t t, 8 k, l.e || ' · 2026 T' || q.t || ' · le faltan' clave, (count(*) filter (where fin.id is not null and cli is not null and not en_compras and not en_libro and not por_numero))::text valor from lados l cross join generate_series(1, 4) q(t) left join fin on fin.e = l.e and fin.a = 2026 and fin.t = q.t group by l.e, q.t
  union all
  select 1 o, l.e e, q.t t, 9 k, l.e || ' · 2026 T' || q.t || ' · le faltan y hay PDF' clave, (count(*) filter (where fin.id is not null and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero))::text valor from lados l cross join generate_series(1, 4) q(t) left join fin on fin.e = l.e and fin.a = 2026 and fin.t = q.t group by l.e, q.t
  union all
  select 2, l.e, 0, 1, l.e || ' · antes de 2026', (select count(*) from fin where fin.e = l.e and a < 2026)::text from lados l
  union all
  select 2, l.e, 0, 2, l.e || ' · sin PDF propio, con el de ERP10 guardado', (select count(*) from fin where fin.e = l.e and pdf_path is null and exists (select 1 from public.conta_estimacion_erp10_pdf p where p.documento_id = fin.id and p.estado = 'guardado'))::text from lados l
  union all
  select 2, l.e, 0, 3, l.e || ' · sin PDF propio, con documento en su asiento', (select count(*) from fin where fin.e = l.e and pdf_path is null and exists (select 1 from public.journal_entry_document p where p.entry_id = fin.entry_id))::text from lados l
  union all
  select 2, l.e, 0, 4, l.e || ' · con PDF · empresa solo por ficha', (select count(*) from fin where fin.e = l.e and pdf_path is not null and por_ficha is not null and por_nif is null)::text from lados l
  union all
  select 2, l.e, 0, 5, l.e || ' · con PDF · ficha y NIF dicen empresas distintas', (select count(*) from fin where fin.e = l.e and pdf_path is not null and por_ficha <> por_nif and cuantas = 1)::text from lados l
  union all
  select 2, l.e, 0, 6, l.e || ' · con PDF · NIF en varias empresas y sin ficha', (select count(*) from fin where fin.e = l.e and pdf_path is not null and por_ficha is null and cuantas > 1)::text from lados l
  union all
  select 2, l.e, 0, 7, l.e || ' · con PDF · sin empresa, con código de ERP10', (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is null and exists (select 1 from public.conta_despacho_empresa x where x.party_id = fin.party_id and x.codigo is not null))::text from lados l
  union all
  select 2, l.e, 0, 8, l.e || ' · con PDF · fuera de las dos listas', (select count(*) from fin where fin.e = l.e and pdf_path is not null and cli is null and not exists (select 1 from public.conta_despacho_empresa x where x.party_id = fin.party_id))::text from lados l
  union all
  select 2, l.e, 0, 9, l.e || ' · faltan con PDF · trimestre de IVA cerrado', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and public._conta_iva_trimestre_cerrado(cli, f) is not null)::text from lados l
  union all
  select 2, l.e, 0, 10, l.e || ' · faltan con PDF · rectificativas', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and doc_type = 'rectificativa')::text from lados l
  union all
  select 2, l.e, 0, 11, l.e || ' · faltan con PDF · solo casa el número', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and por_numero)::text from lados l
  union all
  select 2, l.e, 0, 12, l.e || ' · faltan con PDF · con gastos solos a ERP10', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and enc and solas)::text from lados l
  union all
  select 2, l.e, 0, 13, l.e || ' · faltan con PDF · posteriores al inicio de la salida', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and enc and f >= desde)::text from lados l
  union all
  select 2, l.e, 0, 14, l.e || ' · faltan con PDF · empresa de otra cuenta', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and cuenta_cli <> cuenta)::text from lados l
  union all
  select 3, l.e, 0, 1, l.e || ' · faltan con PDF · libro_ingresos · salida true · activa true', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and modo = 'libro_ingresos' and enc = true and activa = true)::text from lados l
  union all
  select 3, l.e, 0, 2, l.e || ' · faltan con PDF · libro_ingresos · salida true · activa false', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and modo = 'libro_ingresos' and enc = true and activa = false)::text from lados l
  union all
  select 3, l.e, 0, 3, l.e || ' · faltan con PDF · libro_ingresos · salida false · activa true', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and modo = 'libro_ingresos' and enc = false and activa = true)::text from lados l
  union all
  select 3, l.e, 0, 4, l.e || ' · faltan con PDF · libro_ingresos · salida false · activa false', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and modo = 'libro_ingresos' and enc = false and activa = false)::text from lados l
  union all
  select 3, l.e, 0, 5, l.e || ' · faltan con PDF · plan_general · salida true · activa true', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and modo = 'plan_general' and enc = true and activa = true)::text from lados l
  union all
  select 3, l.e, 0, 6, l.e || ' · faltan con PDF · plan_general · salida true · activa false', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and modo = 'plan_general' and enc = true and activa = false)::text from lados l
  union all
  select 3, l.e, 0, 7, l.e || ' · faltan con PDF · plan_general · salida false · activa true', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and modo = 'plan_general' and enc = false and activa = true)::text from lados l
  union all
  select 3, l.e, 0, 8, l.e || ' · faltan con PDF · plan_general · salida false · activa false', (select count(*) from fin where fin.e = l.e and cli is not null and pdf_path is not null and not en_compras and not en_libro and not por_numero and modo = 'plan_general' and enc = false and activa = false)::text from lados l
) x order by o, e, t, k;
