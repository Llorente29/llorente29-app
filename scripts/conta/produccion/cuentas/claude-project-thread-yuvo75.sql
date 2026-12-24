-- scripts/conta/produccion/cuentas/claude-project-thread-yuvo75.sql
--
-- EMC7 · Las emitidas de QBO del 01/10/2026 en adelante que vinieron de ERP10, y las que su cliente ya tiene en sus libros. SOLO LEE. Solo recuentos
-- (T11), siempre las mismas filas. Con corte de fecha: las empresas y las compras creadas antes del 24/12/2026 a las 5:00 de Madrid, para que lo que entra
-- solo cada diez minutos no pare el ensayo. Lo que está en Cegid y no en Sumied cambia cada pocos minutos y no se cuenta aquí.
with emi as materialized (
  select i.id, i.account_id, i.company_id, i.party_id, i.issue_date f, i.number n, i.total, i.pdf_path is not null pdf, public._conta_nif_clave(i.customer->>'nif') nif
    from public.customer_invoice i
   where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.origin = 'traida' and i.doc_type = 'factura' and i.status = 'emitida'
     and i.issue_date between '2026-10-01' and '2026-12-31' and i.created_at < timestamptz '2026-12-24 04:00:00+00' and not coalesce(i.import_repeated, false)),
cas as materialized (
  select e.*, c.id cli
    from emi e left join public.company c on c.account_id = e.account_id and c.is_active and c.id <> e.company_id and c.created_at < timestamptz '2026-12-24 04:00:00+00' and c.id = coalesce(
           (select d.company_id from public.conta_despacho_empresa d where d.account_id = e.account_id and d.party_id = e.party_id and d.company_id is not null limit 1),
           (select case when count(*) = 1 then (array_agg(x.id))[1] end from public.company x where x.account_id = e.account_id and length(e.nif) >= 8 and public._conta_nif_clave(x.tax_id) = e.nif))),
fin as materialized (
  select k.*,
         (select count(*) from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
           where s.company_id = k.cli and s.created_at < timestamptz '2026-12-24 04:00:00+00' and s.discarded_at is null and s.status not in ('anulada', 'descartada')
             and public._conta_nif_clave(coalesce(p.tax_id, s.issuer_tax_id, s.reading->'factura'->'proveedor'->>'nif')) = (select public._conta_nif_clave(tax_id) from public.company where id = k.company_id)
             and public._conta_numero_final(s.invoice_number) = k.n and abs(abs(s.grand_total) - abs(k.total)) <= 0.02 and extract(year from coalesce(s.invoice_date, k.f)) = 2026) veces
    from cas k)
select clave, valor from (
  select 1 o, 'facturas de QBO que vinieron de ERP10' clave, count(*)::text valor from fin
  union all select 2, 'sin su PDF', count(*) filter (where not pdf)::text from fin
  union all select 3, 'con el cliente en Sumied', count(cli)::text from fin
  union all select 4, 'el cliente ya la tiene', count(*) filter (where veces > 0)::text from fin
  union all select 5, 'dos veces en el mismo cliente', count(*) filter (where veces > 1)::text from fin
) t order by o;
