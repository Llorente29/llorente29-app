-- supabase/migrations/20261226T2300_w8i3b8_frango_just_eat_noviembre.sql
--
-- FRANGO 2026 · LAS DOS FACTURAS DE JUST EAT DE NOVIEMBRE QUE FALTABAN, contabilizadas y compensadas. Solo la empresa bd73d3ae-… (1557 en ERP10).
-- Encargo de Julio del 26/12 (17:16 y «avanza al máximo que puedas de frango», 4:51). Mismo criterio que las tres del bloque 5 (20261226T0600).
--
-- Llegaron con el formato nuevo de Just Eat, que Sumied no sabía leer (JEN1). Ya están leídas, «Por revisar», con su PDF y ligadas a su liquidación:
--   OF-ES-26-0004197855  22/11  165,10 (base 136,44 e IVA 28,66)  ventas 453,90 − factura = 288,80, lo que pagó el banco el 25/11
--   OF-ES-26-0004216980  29/11  150,59 (base 124,45 e IVA 26,14)  ventas 398,06 − factura = 247,47, lo que pagó el banco el 02/12
-- Qué hace, con cada una, en su fecha:
--   serie 2  La factura: 62900000 e IVA contra Just Eat (41000026).
--   serie 4  Su compensación: Just Eat la descuenta de lo que paga (41000026 contra 43000004), y la factura queda pagada.
--
-- PARA, sin tocar nada, si una factura no es la medida, si ya hay algo con su número o su importe (regla de oro), si el banco no pagó ese neto o si las
-- cuentas no se mueven exactamente lo de arriba.
--
-- autorizo: 20261226T2300_w8i3b8_frango_just_eat_noviembre.sql (Julio, 26/12 4:51 y 17:16; 19/12 17:58: los hilos aplican solos).
-- destruye: nada: 4 asientos nuevos y 2 facturas que pasan a pagadas, con su registro (conta_respaldo_w8i3b8_justeat). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra. Uno mal puesto se deshace con otro asiento. La salida a ERP10 está parada desde el 26/12:
-- los cuatro esperan ahí hasta que se reanude.

create table if not exists public.conta_respaldo_w8i3b8_justeat (
  invoice_id uuid primary key,
  antes      jsonb not null,
  entry_id   uuid not null,
  pago_id    uuid not null,
  creado_en  timestamptz not null default now()
);
comment on table public.conta_respaldo_w8i3b8_justeat is
  'Frango 2026 · Just Eat de noviembre (26/12): cada factura como estaba, con su asiento y el de su compensación. Se puede borrar cuando las cuentas de 2026 estén depositadas.';
alter table public.conta_respaldo_w8i3b8_justeat enable row level security;
revoke all on public.conta_respaldo_w8i3b8_justeat from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e     constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_local constant uuid := '3289d173-e15c-4047-a6be-f2bf9d951ee8';   -- su único local
  v_quien constant text := 'Claude (encargo de Julio, 26/12)';
  v_c public.company; r record; f public.supplier_invoice; v_21 uuid; v_party uuid; v_r jsonb; v_entry uuid; v_pago uuid; v_txt text; v_n int; v_x numeric;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · Just Eat: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_w8i3b8_justeat) then raise exception 'Frango · Just Eat: ya está hecho. No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);   -- validar pregunta de quién es; sin sesión solo contesta al servidor

  create temp table _je on commit drop as
  select * from (values
    ('209c0849-0b0a-4149-8d59-74a2c4600131'::uuid, 'OF-ES-26-0004197855', '4197855', date '2026-11-22', 136.44, 28.66, 165.10, 288.80, date '2026-11-25'),
    ('2055d45f-0e77-4739-a5d6-d45988d52a42'::uuid, 'OF-ES-26-0004216980', '4216980', date '2026-11-29', 124.45, 26.14, 150.59, 247.47, date '2026-12-02')
  ) x(id, numero, corto, dia, base, iva, total, neto, cobrada);

  select t.id into v_21 from public.tax_rate t where t.tax_system = 'iva' and t.code like 'iva\_%' and t.rate = 21 and t.valid_to is null and t.is_system limit 1;
  if v_21 is null then raise exception 'Frango · Just Eat: no encuentro el IVA del 21 %%.'; end if;

  -- LO MEDIDO, y la regla de oro ------------------------------------------------------------------------------------------
  for r in select * from _je order by dia loop
    select * into f from public.supplier_invoice where id = r.id for update;
    if f.id is null or f.company_id is distinct from v_e or f.invoice_number is distinct from r.numero or f.invoice_date is distinct from r.dia or f.status is distinct from 'en_revision'
       or f.tax_base_total is distinct from r.base or f.tax_total is distinct from r.iva or f.grand_total is distinct from r.total or f.raw_document_url is null or f.journal_entry_id is not null
       or (select count(*) || ' ' || sum(x.base) || ' ' || sum(x.vat_amount) || ' ' || min(x.vat_pct)::int from public.supplier_invoice_tax x where x.supplier_invoice_id = r.id) is distinct from '1 ' || r.base || ' ' || r.iva || ' 21' then
      raise exception 'Frango · Just Eat: la % no es la medida.', r.numero;
    end if;
    if public.conta_recibida_repetida(r.id) is not null then raise exception 'Frango · Just Eat: la % está repetida: %', r.numero, public.conta_recibida_repetida(r.id) ->> 'texto'; end if;
    if exists (select 1 from public.supplier_invoice i where i.account_id = v_c.account_id and i.id <> r.id and i.status <> 'descartada'
                and (i.invoice_number like '%' || r.corto || '%' or (i.supplier_id = f.supplier_id and i.grand_total = r.total)))
       or exists (select 1 from public.journal_entry j left join public.journal_line l on l.entry_id = j.id where j.company_id = v_e and j.status <> 'anulado'
                and (concat_ws(' ', j.concept, j.document_ref, l.concept, l.document_ref) like '%' || r.corto || '%'
                     or (j.entry_date >= date '2026-10-01' and r.total in (l.debit, l.credit)))) then
      raise exception 'Frango · Just Eat: la % o su importe ya están apuntados.', r.numero;
    end if;
    if not exists (select 1 from public.channel_settlement s where s.commission_invoice_id = r.id and s.net_payout = r.neto)
       or (select count(*) from public.bank_movement m where m.company_id = v_e and m.op_date = r.cobrada and m.amount = r.neto) <> 1 then
      raise exception 'Frango · Just Eat: el banco no pagó el neto de la %.', r.numero;
    end if;
  end loop;

  create temp table _je_saldo on commit drop as
  select a.code, sum(l.debit - l.credit) as saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
   where l.company_id = v_e group by a.code;

  -- LOS ASIENTOS ----------------------------------------------------------------------------------------------------------
  for r in select x.*, to_jsonb(i) as antes, i.supplier_id from _je x join public.supplier_invoice i on i.id = x.id order by x.dia loop
    select p.party_id into v_party from public.party_role p where p.account_id = v_c.account_id and p.role = 'supplier' and p.supplier_id = r.supplier_id limit 1;
    if v_party is null then raise exception 'Frango · Just Eat: falta la ficha del proveedor.'; end if;
    update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = r.id;
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 2, 'fecha', r.dia, 'concepto', 'Factura Just Eat · ' || r.numero, 'source_type', 'supplier_invoice', 'source_id', r.id, 'confianza', 'seguro',
        'porque', 'Encargo de Julio del 26/12. La factura viene en el correo de la liquidación de Just Eat. No estaba en Cegid ni en Sumied.', 'razones', '[]'::jsonb, 'party_id', v_party, 'documento', r.numero),
      jsonb_build_array(
        jsonb_build_object('cuenta', '62900000', 'debe', r.base, 'haber', 0, 'local_id', v_local, 'comun', false, 'documento', r.numero),
        jsonb_build_object('cuenta', '47200021', 'debe', r.iva, 'haber', 0, 'local_id', v_local, 'comun', false, 'documento', r.numero,
          'iva', jsonb_build_object('tipo_id', v_21, 'base', r.base, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
        jsonb_build_object('cuenta', '41000026', 'debe', 0, 'haber', r.total, 'local_id', v_local, 'comun', false, 'documento', r.numero, 'tercero_id', v_party)),
      null, v_quien, null);
    v_entry := nullif(v_r ->> 'id', '')::uuid;
    if v_entry is null or coalesce((v_r ->> 'existente')::boolean, false) then raise exception 'Frango · Just Eat: el asiento de la % no ha salido (%).', r.numero, v_r; end if;
    perform public._journal_entry_validar(v_entry, v_quien);

    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 4, 'fecha', r.dia, 'concepto', format('Comisión de Just Eat %s, descontada de sus pagos', r.numero), 'source_type', 'manual', 'confianza', 'seguro',
        'porque', 'Encargo de Julio del 26/12. La plataforma paga las ventas menos su comisión: la factura no se debe, se compensa con lo que debe ella.', 'razones', '[]'::jsonb),
      jsonb_build_array(
        jsonb_build_object('cuenta', '41000026', 'debe', r.total, 'haber', 0, 'comun', true, 'concepto', 'Compensada ' || r.numero),
        jsonb_build_object('cuenta', '43000004', 'debe', 0, 'haber', r.total, 'comun', true, 'concepto', 'Comisión ' || r.numero)),
      '{}'::jsonb, v_quien, null);
    v_pago := nullif(v_r ->> 'id', '')::uuid;
    if v_pago is null or coalesce((v_r ->> 'existente')::boolean, false) then raise exception 'Frango · Just Eat: la compensación de la % no ha salido (%).', r.numero, v_r; end if;
    perform public._journal_entry_validar(v_pago, v_quien);

    if exists (select 1 from public.supplier_invoice_payment where invoice_id = r.id) then   -- Sumied ya la compensó al ligarla a su liquidación: le falta el asiento
      update public.supplier_invoice_payment set entry_id = v_pago where invoice_id = r.id and entry_id is null;
    else
      insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by_name)
      values (v_c.account_id, v_e, r.id, r.dia, r.total, 'compensation', 'Descontada por la plataforma de lo que paga', v_pago, v_quien);
      update public.supplier_invoice set status = 'pagada', paid_at = r.dia, paid_method = 'compensation', payment_method = 'compensation', paid_by_name = v_quien, updated_at = now() where id = r.id;
      insert into public.supplier_invoice_payment_log (account_id, invoice_id, action, paid_at, paid_method, actor_name) values (v_c.account_id, r.id, 'paid', r.dia, 'compensation', v_quien);
    end if;
    update public.supplier_invoice set payment_entry_id = v_pago where id = r.id and payment_entry_id is null;
    insert into public.conta_respaldo_w8i3b8_justeat (invoice_id, antes, entry_id, pago_id) values (r.id, r.antes, v_entry, v_pago);
  end loop;

  -- LO QUE HA SALIDO ------------------------------------------------------------------------------------------------------
  select count(*) into v_n from public.conta_respaldo_w8i3b8_justeat b join _je x on x.id = b.invoice_id
    join public.supplier_invoice i on i.id = b.invoice_id and i.status = 'pagada' and i.journal_entry_id = b.entry_id and i.payment_entry_id = b.pago_id
    join public.journal_entry j on j.id = b.entry_id and j.status = 'validado' and j.entry_date = x.dia
    join public.journal_entry p on p.id = b.pago_id and p.status = 'validado' and p.entry_date = x.dia
   where (select sum(y.amount) from public.supplier_invoice_payment y where y.invoice_id = i.id and y.entry_id = b.pago_id) = x.total;
  if v_n <> 2 then raise exception 'Frango · Just Eat: bien quedan % y no 2.', v_n; end if;
  select string_agg(code || ' ' || mueve, ' · ' order by code) into v_txt from (
    select a.code, (sum(l.debit - l.credit) - coalesce((select s.saldo from _je_saldo s where s.code = a.code), 0))::numeric(14,2) as mueve
      from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
     where l.company_id = v_e group by a.code) z where mueve <> 0;
  if v_txt is distinct from '43000004 -315.69 · 47200021 54.80 · 62900000 260.89' then raise exception 'Frango · Just Eat: las cuentas se mueven de otra forma: %', v_txt; end if;
  select count(distinct v.entry_id), sum(v.deductible_amount) into v_n, v_x from public.conta_respaldo_w8i3b8_justeat b join public.vat_book_entry v on v.entry_id = b.entry_id and v.voided_at is null and v.book = 'received';
  if v_n <> 2 or v_x <> 54.80 then raise exception 'Frango · Just Eat: en el libro de recibidas hay % facturas y % de IVA.', v_n, v_x; end if;
  raise notice 'Frango · Just Eat: 2 facturas contabilizadas y compensadas (315,69; IVA 54,80).';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
