-- supabase/migrations/20261224T1910_c69pce_soc4_primeras_tres.sql
--
-- SOC4 · LAS TRES PRIMERAS SOCIEDADES (1562, 1567 y 1510 de ERP10, dentro desde el 24/12 a las 7:38). Sus asientos y saldos son los de ERP10. Faltaban dos cosas,
-- y ninguna mueve un asiento, un saldo ni un modelo:
--   1 · LO PENDIENTE de tres compras con retención (dos de la 1510 y una de la 1567). ERP10 da el total ya sin la retención y Sumied se la volvía a quitar: salían
--       a pagar 163,80 donde se deben 190,80 (dos) y 65,92 donde se deben 76,57. El programa se arregla en el mismo PR (casarPagos.ts).
--   2 · UNA FACTURA de la 1567 (su asiento 2/1 sí entró) que estaba en la bandeja de QBO, sin apuntar, a nombre de la 1567. Se descarta en QBO con su motivo y entra
--       en la 1567 atada a su asiento y con su papel, igual que las otras cuatro. Los importes salen del asiento.
-- PARA, sin tocar nada, si algo no es lo medido el 24/12 a las 8:00. Fuera de producción (sin esas empresas) no hace nada. Se puede pasar dos veces.
-- Ni nombres ni N.I.F. aquí (T11).
-- Vuelta atrás: supabase/vuelta-atras/20261224T1910_c69pce_soc4_primeras_tres.down.sql

do $$
declare
  c1510 constant uuid := '86b7e717-f0c4-4174-8500-857b8f494240';
  c1567 constant uuid := '8a77b742-f96c-4639-8461-85189f97830d';
  v_papel constant uuid := '46d515bc-568c-4a9e-b447-02ad5c52c138';     -- en la bandeja de QBO
  v_asiento constant uuid := 'fed8869c-aa6f-4ca5-bbf9-40541a369a94';   -- 2/1 de la 1567
  v_hermana constant uuid := '5e93c59e-59da-4cfd-a0f7-5920e00f48a2';   -- la siguiente del mismo proveedor, bien traída
  v_nueva constant uuid := '50c40000-0000-4000-8000-000000000001';
  v_quien constant text := 'Claude (encargo de Julio, 24/12)';
  p public.supplier_invoice; h public.supplier_invoice; v_n integer; v_mal text;
  v_base numeric; v_iva numeric; v_ret numeric; v_total numeric; v_base_iva numeric; v_pct numeric; v_ret_id uuid; v_ret_base numeric; v_fecha date;
begin
  if not exists (select 1 from public.company where id = c1567) then raise notice 'SOC4: esta base no tiene esas sociedades. No se hace nada.'; return; end if;
  if exists (select 1 from public.supplier_invoice where id = v_nueva) then raise notice 'SOC4: ya estaba hecho.'; return; end if;

  -- 1 · Lo pendiente
  update public.supplier_invoice i set import_pending = i.grand_total, updated_at = now()
   where i.id in ('6d0e57ea-c43b-4dee-b1c0-e62d2bb3b7ac', '4d1229b1-882b-45fd-9d20-93fca6b7f025', '5e93c59e-59da-4cfd-a0f7-5920e00f48a2')
     and i.company_id in (c1510, c1567) and i.source = 'traida' and i.status = 'aprobada' and i.withholding_amount > 0
     and i.import_pending = i.grand_total - i.withholding_amount;
  get diagnostics v_n = row_count;
  if v_n <> 3 then raise exception 'SOC4: eran 3 compras con lo pendiente mal, y hay %.', v_n; end if;

  -- 2 · La factura
  select * into p from public.supplier_invoice where id = v_papel for update;
  select * into h from public.supplier_invoice where id = v_hermana;
  if p.id is null or p.status <> 'en_revision' or p.journal_entry_id is not null or p.grand_total <> 409.83 or p.supplier_id is distinct from h.supplier_id or h.company_id <> c1567
     or exists (select 1 from public.journal_entry e where e.source_type = 'supplier_invoice' and e.source_id = p.id and e.status <> 'anulado')
     or public._conta_recibida_trabas(p.id) is not null or public._conta_de_quien(p.id)->>'sociedad_id' is distinct from c1567::text then
    raise exception 'SOC4: el papel de la bandeja de QBO no está como se midió.';
  end if;
  select j.entry_date into v_fecha from public.journal_entry j where j.id = v_asiento and j.company_id = c1567 and j.status = 'validado' and j.external_program = 'ERP10' and j.external_series = '2' and j.external_number = '1';
  if v_fecha is null or exists (select 1 from public.supplier_invoice i where i.journal_entry_id = v_asiento) then raise exception 'SOC4: el asiento 2/1 de la 1567 no está, o ya tiene factura.'; end if;
  select sum(l.debit - l.credit) filter (where a.code ~ '^6'), sum(l.debit) filter (where a.code ~ '^472'), sum(l.credit) filter (where a.code ~ '^4751'), sum(l.credit - l.debit) filter (where a.code ~ '^41'),
         sum(l.tax_base) filter (where l.vat_book = 'received'), max(l.withholding_rate_id::text)::uuid, sum(l.withholding_base)
    into v_base, v_iva, v_ret, v_total, v_base_iva, v_ret_id, v_ret_base
    from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = v_asiento;
  if v_total is distinct from p.grand_total or v_base + v_iva - v_ret is distinct from v_total or v_iva is distinct from p.tax_total or v_ret is distinct from p.withholding_amount then
    raise exception 'SOC4: el asiento y el papel no dicen lo mismo.';
  end if;
  select t.vat_pct into v_pct from public.supplier_invoice_tax t where t.supplier_invoice_id = p.id and t.base = v_base_iva and t.vat_amount = v_iva;
  if v_pct is null then raise exception 'SOC4: el IVA del papel no es el del asiento.'; end if;

  update public.supplier_invoice
     set status_before_discard = status, status = 'descartada', discarded_at = now(), discarded_by_name = v_quien,
         discard_reason = 'Va a nombre de otra sociedad y ya está en su contabilidad: el asiento 2/1 de la 1567 en ERP10', updated_at = now()
   where id = p.id;
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  values (p.account_id, p.company_id, p.inbox_id, p.id, 'persona', v_quien, 'descartada', 'No es una compra de esta empresa: va a nombre de la 1567 y ya está en su contabilidad, con el asiento 2/1 de ERP10.',
          jsonb_build_object('antes', 'en_revision', 'propuestas_descartadas', 0));

  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, withholding_rate_id, withholding_amount,
      withholding_base, journal_entry_id, needs_review, created_by, created_by_name, approved_at, approved_by, approved_by_name, issuer_name, issuer_tax_id, import_run_id, import_pending, raw_document_url)
  values (v_nueva, h.account_id, c1567, h.supplier_id, p.invoice_number, v_fecha, 'aprobada', 'traida', v_base, v_iva, v_total, v_ret_id, v_ret,
      v_ret_base, v_asiento, false, h.created_by, h.created_by_name, now(), h.approved_by, h.approved_by_name, h.issuer_name, h.issuer_tax_id, h.import_run_id, v_total, p.raw_document_url);
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, import_position)
  select h.account_id, v_nueva, x.pct, x.base, x.iva, x.pos from (values (v_pct, v_base_iva, v_iva, 1), (0, v_base - v_base_iva, 0, 2)) x(pct, base, iva, pos) where x.base <> 0;

  -- Lo que se cuenta de ella
  update public.import_run set counts = counts || '{"facturas_recibidas": 5, "mirar": 0}', detail = detail || jsonb_build_object('mirar', '[]'::jsonb, 'mirar_antes_soc4', detail->'mirar')
   where id = h.import_run_id and jsonb_array_length(detail->'mirar') = 1;   -- el único aviso es el de esta factura
  if not found then raise exception 'SOC4: el alta de la 1567 no tiene un solo aviso.'; end if;
  update public.conta_alta_sociedad set comprobacion = jsonb_set(jsonb_set(comprobacion, '{dentro,facturas}', '5'), '{dentro,facturas_fuera}', '[]'), cambiado_en = now() where company_id = c1567 and codigo = '1567';

  -- Al acabar: en las dos, lo que queda por pagar de cada cuenta es su saldo, y cada factura de la 1567 tiene su asiento.
  select string_agg(q.code, ', ') into v_mal from (
    select a.code, a.id, sum(l.credit - l.debit) saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
     where j.company_id in (c1510, c1567) and j.status = 'validado' and a.code ~ '^4[01]' group by 1, 2) q
   where q.saldo <> coalesce((select sum(i.import_pending) from public.supplier_invoice i where i.source = 'traida' and i.status in ('aprobada', 'pagada')
     and exists (select 1 from public.journal_line x where x.entry_id = i.journal_entry_id and x.company_account_id = q.id)), 0);
  if v_mal is not null then raise exception 'SOC4: lo pendiente no da el saldo en: %.', v_mal; end if;
  select count(*) into v_n from public.supplier_invoice i join public.journal_entry j on j.id = i.journal_entry_id and j.company_id = i.company_id where i.company_id = c1567 and i.status = 'aprobada';
  if v_n <> 5 then raise exception 'SOC4: la 1567 tiene % facturas con su asiento, y ERP10 5.', v_n; end if;
  raise notice 'SOC4: 3 pendientes corregidos y la factura del 2/1 de la 1567, dentro. Lo que queda por pagar da el saldo en todas las cuentas.';
end $$;
