-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn.sql
--
-- EMC1 · Las emitidas del 4T de QBO (q) y de la autónoma (a) que le faltan a cada cliente. SOLO LEE. Solo recuentos (T11), siempre las mismas filas.
-- La misma regla que conta_emitidas_a_clientes_pendientes y conta_emitida_a_cliente_apuntar (que aún no existen al medir el antes).
with emi as materialized (
  select case i.company_id when '58e574ec-012a-4483-9f5b-3501cc023ba4' then 'q' else 'a' end e, i.id, i.account_id, i.company_id, i.party_id, i.issue_date f, i.number, i.total, i.pdf_sha256 sha,
         public._conta_nif_clave(i.customer->>'nif') nif, i.withholding_amount ret, (select count(*) from public.customer_invoice_suplido x where x.invoice_id = i.id) sup
    from public.customer_invoice i
   where i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and i.status = 'emitida' and i.pdf_path is not null and i.issue_date between '2026-10-01' and '2026-12-31'),
cas as materialized (
  select e.*, coalesce((select d.company_id from public.conta_despacho_empresa d where d.account_id = e.account_id and d.party_id = e.party_id and d.company_id is not null limit 1),
           (select case when count(*) = 1 then (array_agg(c.id))[1] end from public.company c where c.account_id = e.account_id and length(e.nif) >= 8 and public._conta_nif_clave(c.tax_id) = e.nif)) cli
    from emi e),
bien as materialized (
  select x.*, public.conta_mes_cerrado(c.id, x.f) or public._conta_iva_trimestre_cerrado(c.id, x.f) is not null cerrado
    from cas x join public.company c on c.id = x.cli and c.account_id = x.account_id and c.is_active and c.id <> x.company_id),
rec as materialized (
  select s.id, s.company_id, s.invoice_number num, s.invoice_date f, abs(s.grand_total) total, s.raw_document_url is not null pdf, public._conta_nif_clave(coalesce(p.tax_id, s.issuer_tax_id, s.reading->'factura'->'proveedor'->>'nif')) nif
    from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
   where s.company_id in (select cli from bien) and s.discarded_at is null and s.status not in ('anulada', 'descartada')),
fin as materialized (
  select b.*, r.id rid, r.pdf rpdf, r.igual,
         exists (select 1 from public.document_inbox d where d.account_id = b.account_id and d.sha256 = b.sha) papel
    from bien b join public.company em on em.id = b.company_id
    left join lateral (
      select z.id, z.pdf, coalesce(z.n = b.number and abs(z.total - abs(b.total)) <= 0.02, false) igual
        from (select r.*, nullif(left(ltrim(substring(coalesce(r.num, '') from '([0-9]+)[^0-9]*$'), '0'), 15), '')::bigint n from rec r) z
       where z.company_id = b.cli and z.nif = public._conta_nif_clave(em.tax_id) and extract(year from z.f) = 2026
         and (z.n = b.number and coalesce(split_part(substring(z.num from '([0-9]+/[0-9]+)$'), '/', 1), '') in ('', (select series_code from public.customer_invoice where id = b.id))
              or abs(z.total - abs(b.total)) <= 0.02 and z.f between b.f - 3 and b.f + 3)
       order by 3 desc limit 1) r on true),
lados(e) as (values ('q'), ('a'))
select clave, valor from (
  select l.e, m.k, l.e || ' · ' || m.que clave, (select case m.k
      when 1 then count(*) when 2 then count(*) filter (where not cerrado) when 3 then count(*) filter (where not cerrado and rid is null and not papel)
      when 4 then count(*) filter (where not cerrado and igual and not rpdf) when 5 then count(*) filter (where not cerrado and igual and rpdf)
      when 6 then count(*) filter (where not cerrado and rid is not null and not igual) when 7 then count(*) filter (where not cerrado and rid is null and papel)
      when 8 then count(*) filter (where not cerrado and rid is null and not papel and sup > 0) when 9 then count(*) filter (where not cerrado and rid is null and not papel and ret <> 0)
      when 10 then count(distinct cli) filter (where not cerrado and rid is null and not papel) end from fin where fin.e = l.e)::text valor
    from lados l cross join (values (1, 'con PDF y cliente en Sumied'), (2, 'sin cerrar'), (3, 'entran nuevas'), (4, 'solo les falta el PDF'), (5, 'ya la tienen con PDF'), (6, 'en duda: una parecida'),
      (7, 'en duda: el mismo papel ya llegó'), (8, 'nuevas con suplidos'), (9, 'nuevas con retención'), (10, 'clientes que reciben alguna nueva')) m(k, que)
) t order by e, k;
