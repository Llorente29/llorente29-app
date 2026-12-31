-- scripts/conta/produccion/cuentas/claude-project-thread-d5szpu.sql
--
-- ALT14 · LO QUE CUENTA LA TANDA, antes y después, en las sociedades dadas de alta. SOLO LEE: ni un asiento, ni un apunte, ni un saldo cambia.
select clave, valor from (
  select 1 o, 'sociedades dentro · asientos' clave, count(*)::text valor from public.journal_entry j join public.conta_alta_sociedad s on s.company_id = j.company_id and s.estado = 'dentro' where j.created_at < timestamptz '2026-12-31 00:00:00+01'
  union all
  select 2, 'sociedades dentro · apuntes, debe y haber', concat_ws(' · ', count(*), sum(l.debit), sum(l.credit)) from public.journal_line l join public.conta_alta_sociedad s on s.company_id = l.company_id and s.estado = 'dentro' where l.created_at < timestamptz '2026-12-31 00:00:00+01'
  union all
  select 3, 'sociedades dentro · facturas recibidas y su total', concat_ws(' · ', count(*), sum(i.grand_total)) from public.supplier_invoice i join public.conta_alta_sociedad s on s.company_id = i.company_id and s.estado = 'dentro' where i.created_at < timestamptz '2026-12-31 00:00:00+01'
  union all
  select 4, 'el resto de empresas · líneas del libro del I.V.A.', count(*)::text from public.vat_book_entry v where v.created_at < timestamptz '2026-12-31 00:00:00+01' and not exists (select 1 from public.conta_alta_sociedad s where s.company_id = v.company_id)
  union all
  select 5, 'asientos con la marca de descuadre', count(*)::text from public.journal_entry e where e.created_at < timestamptz '2026-12-31 00:00:00+01' and e.reasons @> '[{"decision": "descuadre-de-diez"}]'::jsonb
) t order by o, clave;
