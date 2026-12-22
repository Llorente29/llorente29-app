-- scripts/conta/produccion/cuentas/claude-project-thread-gcdi3a.sql
--
-- gcdi3a · conta_recibida_repetida mira también el libro de Cegid · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Con un corte fijo (22/12/2026 a las 23:00 de Madrid), porque lo que llega después no es de esta tanda. Por empresa (regla 9): facturas recibidas por revisar con un asiento vivo en el libro, del mismo total, a ±7 días y en un proveedor 40/41
-- que NO es la suya. Es lo que la nueva regla marcará como «ya está en Cegid».
select 'cuenta ' || f.account_id || ' · por revisar con asiento igual en el libro' clave, count(*)::text valor
  from public.supplier_invoice f
 where f.created_at < timestamptz '2026-12-22 23:00:00+01' and f.status = 'en_revision' and f.invoice_date is not null and coalesce(f.grand_total, 0) <> 0 and f.not_duplicate_confirmed_at is null
   and exists (select 1 from public.journal_entry e
                where e.account_id = f.account_id and e.company_id is not distinct from f.company_id and e.voided_at is null
                  and not (e.source_type = 'supplier_invoice' and e.source_id = f.id)
                  and e.entry_date between f.invoice_date - 7 and f.invoice_date + 7
                  and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id
                               where l.entry_id = e.id and a.code ~ '^(40|41)' and round(abs(l.credit - l.debit) * 100) = round(abs(f.grand_total) * 100)))
 group by f.account_id order by 1;
