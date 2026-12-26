-- supabase/migrations/20261226T1550_d5szpu_soc4_siete_compras_dos_veces.sql
--
-- SOC4 · LAS SIETE COMPRAS QUE ERP10 TIENE DOS VECES Y EL ALTA DEJÓ CON UNA SOLA FACTURA (717, 1407 y 1476). Es lo que ya hace el alta con la 20261226T1540.
--   · Tres están dos veces en la misma sociedad: la 717 (asiento 2/14), la 1407 (2/36) y la 1476 (2/158).
--   · Cuatro de la 1476 (2/16, 2/18, 2/22 y 2/23) están también en la contabilidad de otro cliente del despacho, el 1235.
-- Sus siete asientos y sus siete líneas del libro de I.V.A. ya están, iguales que en ERP10. AÑADE la factura de cada uno, copiada de la que hay, atada a su asiento y
-- marcada «ERP10 la tiene dos veces». Las tres primeras, sin nada pendiente (no se deben dos veces); las otras, lo que da el saldo de su proveedor. No cambia ni un asiento, ni un saldo, ni una casilla. En ERP10 no se toca nada.
-- PARA si algo no es lo medido el 26/12. Fuera de producción no hace nada. Se puede pasar dos veces. Sin nombres ni N.I.F. (T11).
-- Prueba: supabase/staging/sql/20261226_d5szpu_soc4_dos_veces_en_erp10_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T1550_d5szpu_soc4_siete_compras_dos_veces.down.sql

do $$
declare
  x record; v_o public.supplier_invoice; v_n integer; v_ya integer; v_id uuid;
begin
  if not exists (select 1 from public.company where id = 'e32eebba-66dd-436d-b4d5-7f7f7b33f914') then raise notice 'SOC4: esta base no tiene esas sociedades. No se hace nada.'; return; end if;
  select count(*) into v_ya from public.supplier_invoice where id::text like '50c40000-0000-4000-8000-00000000030_';
  if v_ya = 7 then raise notice 'SOC4: ya estaba hecho.'; return; end if;
  if v_ya <> 0 then raise exception 'SOC4: hay % de las 7.', v_ya; end if;
  for x in
    select t.*, j.id asiento, j.import_run_id, (select sum(l.credit - l.debit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code ~ '^4[01]') a_pagar
      from (values (1, '62f33e24-d1fe-44b2-9c7d-d58617466689'::uuid, '14', '62f33e24-d1fe-44b2-9c7d-d58617466689'::uuid, '2026/1/23', 106.00, 0),
                   (2, '01183c83-ece5-4eb9-adb1-5864755df5af', '36', '01183c83-ece5-4eb9-adb1-5864755df5af', '2026/1/86', 48.40, 0),
                   (3, 'e32eebba-66dd-436d-b4d5-7f7f7b33f914', '158', 'e32eebba-66dd-436d-b4d5-7f7f7b33f914', '6484', 316.52, 0),
                   (4, 'e32eebba-66dd-436d-b4d5-7f7f7b33f914', '16', 'f5fa16e2-138c-4722-ab33-667c3e716866', '0281', 259.18, 0),
                   (5, 'e32eebba-66dd-436d-b4d5-7f7f7b33f914', '18', 'f5fa16e2-138c-4722-ab33-667c3e716866', '7683', 12.35, 0),
                   (6, 'e32eebba-66dd-436d-b4d5-7f7f7b33f914', '22', 'f5fa16e2-138c-4722-ab33-667c3e716866', '8120', 255.55, 0),
                   (7, 'e32eebba-66dd-436d-b4d5-7f7f7b33f914', '23', 'f5fa16e2-138c-4722-ab33-667c3e716866', '0038', 1004.61, 1004.61)) t(o, empresa, documento, de, numero, total, pendiente)
      join public.journal_entry j on j.company_id = t.empresa and j.external_series = '2' and j.external_number = t.documento and j.status = 'validado'
       and j.entry_date between date '2026-01-01' and date '2026-12-31' and j.concept like t.numero || '-%'
     order by t.o
  loop
    select * into strict v_o from public.supplier_invoice i where i.company_id = x.de and i.invoice_number = x.numero and i.source = 'traida' and i.grand_total = x.total and i.status not in ('anulada', 'descartada');
    if x.a_pagar <> x.total or exists (select 1 from public.supplier_invoice i where i.journal_entry_id = x.asiento) then raise exception 'SOC4: la % (%) no es como se midió.', x.o, x.documento; end if;
    v_id := ('50c40000-0000-4000-8000-00000000030' || x.o)::uuid;
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total,
        withholding_rate_id, withholding_amount, withholding_base, journal_entry_id, needs_review, created_by, created_by_name, approved_at, approved_by, approved_by_name,
        issuer_name, issuer_tax_id, import_run_id, import_mark, import_pending, not_duplicate_confirmed_at, not_duplicate_confirmed_by_name)
    values (v_id, v_o.account_id, x.empresa, v_o.supplier_id, v_o.invoice_number, v_o.invoice_date, case when x.pendiente = 0 then 'pagada' else 'aprobada' end, 'traida', v_o.tax_base_total, v_o.tax_total, v_o.grand_total,
        v_o.withholding_rate_id, v_o.withholding_amount, v_o.withholding_base, x.asiento, false, v_o.created_by, 'ERP10 (traída)', now(), v_o.approved_by, 'ERP10 (traída)',
        v_o.issuer_name, v_o.issuer_tax_id, x.import_run_id, null, x.pendiente, now(), 'ERP10 la tiene dos veces');
    insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount)
      select z.account_id, v_id, z.vat_pct, z.base, z.vat_amount from public.supplier_invoice_tax z where z.supplier_invoice_id = v_o.id;
  end loop;
  -- Cada una, igual que la línea del libro de su asiento.
  select count(*) into v_n from public.supplier_invoice i join public.vat_book_entry b on b.entry_id = i.journal_entry_id and b.book = 'received' and b.voided_at is null and b.tax_base = i.tax_base_total and b.tax_amount = i.tax_total
   where i.id::text like '50c40000-0000-4000-8000-00000000030_';
  if v_n <> 7 then raise exception 'SOC4: solo % de las 7 coinciden con su línea del libro.', v_n; end if;
  raise notice 'SOC4: siete compras, las que ERP10 tiene dos veces.';
end $$;
