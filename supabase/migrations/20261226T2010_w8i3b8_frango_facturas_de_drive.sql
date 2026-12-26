-- supabase/migrations/20261226T2010_w8i3b8_frango_facturas_de_drive.sql
--
-- FRANGO 2026 · 20 FACTURAS DE COMPRA DE OCTUBRE Y NOVIEMBRE QUE ESTABAN EN DRIVE, con su pago en efectivo. Solo la empresa bd73d3ae-… (1557 en ERP10).
-- Julio, 26/12 17:16: «1 ok», a contabilizar las facturas de Drive que no están ni en Sumied ni en Cegid. Aquí van las de esta empresa.
--
-- Qué hace: 20 facturas (459,46 €: base 409,98 e IVA 49,48; 221,12 de octubre y 238,34 de noviembre), cada una con dos asientos en su fecha:
--   serie 2  La factura: gasto en la cuenta de siempre de ese proveedor (60200000 o 60000000), IVA por su tipo y el total a su proveedor.
--   serie 4  Su pago: el proveedor contra la 55500002 («Caja, pendiente de justificar»), y no contra la 570: el efectivo que salió del cajón y del cajero ya
--            pasó entero a la 55500002 en el bloque 5. Estas facturas justifican una parte. La 570 sigue, cada fin de mes, con lo que contó Revo.
-- Que se pagaron en efectivo se deduce: son compras de mostrador y ninguna está en los dos bancos. La factura lo dice en su nota.
-- Las cuatro simplificadas llevan el NIF y el nombre de la empresa y la cuota aparte: su IVA se deduce (art. 7.2 del Real Decreto 1619/2012).
-- Se queda fuera la 21.ª de la lista (04/10, 50,47 €): su número no se lee en el papel.
-- El PDF se pone después, con conta-drive-gastos («papel»): de qué fichero y de qué página es cada una queda en el registro.
--
-- PARA, sin tocar nada, si una ya está en Sumied o en Cegid (regla de oro), si hay en el banco un cargo de su importe desde su fecha, si falta una cuenta o si
-- las cuentas no se mueven exactamente lo de arriba.
--
-- autorizo: 20261226T2010_w8i3b8_frango_facturas_de_drive.sql (Julio, 26/12 17:16; 19/12 17:58: los hilos aplican solos).
-- destruye: nada de lo que había: solo cambia (update) las 20 facturas que crea. Con su registro (conta_respaldo_w8i3b8_frango). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace con otro asiento.

create table if not exists public.conta_respaldo_w8i3b8_frango (
  n          int primary key,
  invoice_id uuid not null,
  entry_id   uuid not null,
  pago_id    uuid not null,
  pdf        text not null check (pdf in ('octubre', 'noviembre')),
  pagina     int not null,
  creado_en  timestamptz not null default now()
);
comment on table public.conta_respaldo_w8i3b8_frango is
  'Frango 2026 · facturas de Drive (26/12): cada factura con su asiento, el de su pago, y el PDF y la página de donde sale. Se puede borrar cuando las cuentas de 2026 estén depositadas.';
alter table public.conta_respaldo_w8i3b8_frango enable row level security;
revoke all on public.conta_respaldo_w8i3b8_frango from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e     constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_local constant uuid := '3289d173-e15c-4047-a6be-f2bf9d951ee8';   -- su único local
  v_quien constant text := 'Claude (encargo de Julio, 26/12)';
  v_c public.company; r record; t record; v_n int; v_x numeric; v_r jsonb; v_inv uuid; v_entry uuid; v_pago uuid; v_lineas jsonb;
  v_prov text; v_gasto text; v_472 text; v_party uuid; v_nombre text; v_txt text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · facturas de Drive: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_w8i3b8_frango) then raise exception 'Frango · facturas de Drive: ya está hecho. No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);   -- validar pregunta de quién es; sin sesión solo contesta al servidor

  create temp table _fd on commit drop as
  select x.*, null::uuid as id from (values
    (1, '2026096595', date '2026-10-01', '5bc492df-6cf2-4457-9b34-88e0fc27db2f'::uuid, 0.00, 0.00, 0.00, 0.00, 4.50, 0.95, 5.45, 'octubre', 1),
    (2, '2026FBFN00335799', date '2026-10-05', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 0.00, 0.00, 0.00, 0.00, 5.78, 1.21, 6.99, 'octubre', 4),
    (3, '2026FBFN00342423', date '2026-10-10', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 0.00, 0.00, 0.00, 0.00, 10.93, 2.30, 13.23, 'octubre', 3),
    (4, '2026FBFN00349388', date '2026-10-16', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 0.00, 0.00, 0.00, 0.00, 7.43, 1.56, 8.99, 'octubre', 11),
    (5, '2026FBFN00350714', date '2026-10-17', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 0.00, 0.00, 0.00, 0.00, 13.78, 2.89, 16.67, 'octubre', 10),
    (6, '2026FBFN00350933', date '2026-10-17', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 4.95, 0.20, 39.88, 3.99, 0.00, 0.00, 49.02, 'octubre', 9),
    (7, '2026FBFN00353987', date '2026-10-20', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 0.00, 0.00, 0.00, 0.00, 2.64, 0.56, 3.20, 'octubre', 8),
    (8, '2026FBFN00355473', date '2026-10-21', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 0.00, 0.00, 0.00, 0.00, 11.57, 2.43, 14.00, 'octubre', 7),
    (9, '2026FBFN00358617', date '2026-10-24', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 6.76, 0.27, 37.45, 3.75, 0.00, 0.00, 48.23, 'octubre', 6),
    (10, '1026', date '2026-10-29', 'ac6ed8d2-eb4b-4532-b6e9-22e6e96563cc'::uuid, 0.00, 0.00, 0.00, 0.00, 5.79, 1.21, 7.00, 'octubre', 12),
    (11, '2026FBFN00366951', date '2026-10-31', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 3.43, 0.14, 40.70, 4.07, 0.00, 0.00, 48.34, 'octubre', 5),
    (12, '2026114044', date '2026-11-06', '5bc492df-6cf2-4457-9b34-88e0fc27db2f'::uuid, 0.00, 0.00, 0.00, 0.00, 8.60, 1.80, 10.40, 'noviembre', 9),
    (13, '2026FBFN00376835', date '2026-11-08', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 0.00, 0.00, 44.75, 4.47, 0.00, 0.00, 49.22, 'noviembre', 8),
    (14, '2026FBFN00378067', date '2026-11-09', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 0.00, 0.00, 0.00, 0.00, 6.94, 1.46, 8.40, 'noviembre', 6),
    (15, '2026116702', date '2026-11-13', '5bc492df-6cf2-4457-9b34-88e0fc27db2f'::uuid, 0.00, 0.00, 0.00, 0.00, 12.03, 2.52, 14.55, 'noviembre', 1),
    (16, '2026FBFN00383299', date '2026-11-14', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 4.48, 0.18, 40.46, 4.05, 0.00, 0.00, 49.17, 'noviembre', 5),
    (17, '2026117154', date '2026-11-14', '5bc492df-6cf2-4457-9b34-88e0fc27db2f'::uuid, 0.00, 0.00, 0.00, 0.00, 2.44, 0.51, 2.95, 'noviembre', 10),
    (18, '2026FBFN00391474', date '2026-11-21', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 0.00, 0.00, 0.00, 0.00, 4.55, 0.95, 5.50, 'noviembre', 4),
    (19, '2026FBFN00391873', date '2026-11-22', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 13.28, 0.53, 32.15, 3.21, 0.64, 0.14, 49.95, 'noviembre', 3),
    (20, '2026FBFN00399523', date '2026-11-29', '1b9efc36-2c34-4582-ba92-25ee3eef55c6'::uuid, 5.87, 0.23, 37.56, 3.76, 0.64, 0.14, 48.20, 'noviembre', 2)
  ) x(n, numero, dia, prov, b4, c4, b10, c10, b21, c21, total, pdf, pagina);

  -- LO LEÍDO: suma y no se repite.
  select count(*), sum(total) into v_n, v_x from _fd where b4 + c4 + b10 + c10 + b21 + c21 = total;
  if v_n <> 20 or v_x <> 459.46 or (select count(distinct (prov, numero)) from _fd) <> 20 then raise exception 'Frango · facturas de Drive: lo leído no suma: % facturas, %.', v_n, v_x; end if;

  -- LA REGLA DE ORO (Julio, 22/12). Por número, en cualquier estado y en cualquier asiento.
  select string_agg(f.numero, ', ') into v_txt from _fd f
   where exists (select 1 from public.supplier_invoice i where i.account_id = v_c.account_id and i.supplier_id = f.prov and public._conta_numero_clave(i.invoice_number) = public._conta_numero_clave(f.numero))
      or (length(f.numero) >= 8 and exists (select 1 from public.journal_entry j left join public.journal_line l on l.entry_id = j.id
             where j.company_id = v_e and (j.concept like '%' || f.numero || '%' or j.document_ref like '%' || f.numero || '%' or l.concept like '%' || f.numero || '%' or l.document_ref like '%' || f.numero || '%')));
  if v_txt is not null then raise exception 'Frango · facturas de Drive: ya están: %', v_txt; end if;
  -- El mismo proveedor, desde el 01/10: ninguna apuntada (lo único suyo es el reparto de unas comisiones, en la serie 4).
  if exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account_link k on k.company_id = v_e and k.entity = 'supplier' and k.role = 'principal' and k.company_account_id = l.company_account_id
              where l.company_id = v_e and k.entity_id in (select prov::text from _fd) and j.entry_date >= date '2026-10-01' and j.series <> 4) then
    raise exception 'Frango · facturas de Drive: esos proveedores ya tienen algo apuntado desde el 01/10.';
  end if;
  -- Ninguna se pagó por el banco.
  select string_agg(f.numero, ', ') into v_txt from _fd f where exists (select 1 from public.bank_movement m where m.company_id = v_e and m.amount = -f.total and m.op_date between f.dia - 1 and f.dia + 30);
  if v_txt is not null then raise exception 'Frango · facturas de Drive: hay en el banco un cargo de su importe: %', v_txt; end if;

  create temp table _fd_saldo on commit drop as
  select a.code, sum(l.debit - l.credit) as saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
   where l.company_id = v_e group by a.code;

  -- 1 · LAS FACTURAS, por revisar -----------------------------------------------------------------------------------------
  for r in select * from _fd order by n loop
    insert into public.supplier_invoice (account_id, company_id, supplier_id, location_id, doc_kind, invoice_number, invoice_date, status, source, arrival_channel,
                                         tax_base_total, tax_total, grand_total, payment_method, needs_review, notes, created_by_name)
    values (v_c.account_id, v_e, r.prov, v_local, 'invoice', r.numero, r.dia, 'en_revision', 'manual', 'subida', r.b4 + r.b10 + r.b21, r.c4 + r.c10 + r.c21, r.total, 'cash', false,
            format('De la carpeta de Drive del cliente (PDF de %s, página %s). Pagada en efectivo: se deduce de que no hay cargo en el banco.', r.pdf, r.pagina), v_quien)
    returning id into v_inv;
    insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, tax_rate_id, vat_pct, base, vat_amount)
    select v_c.account_id, v_inv, tr.id, x.pct, x.base, x.cuota from (values (4, r.b4, r.c4), (10, r.b10, r.c10), (21, r.b21, r.c21)) x(pct, base, cuota)
      join public.tax_rate tr on tr.is_system and tr.treatment = 'taxed' and tr.rate = x.pct and tr.territory = 'peninsula_baleares' and tr.valid_to is null where x.base <> 0;
    update _fd set id = v_inv where n = r.n;
  end loop;
  -- Y ahora, la comprobación de siempre: por número, y por importe con los asientos de Cegid de esos días.
  select string_agg(f.numero || ': ' || (public.conta_recibida_repetida(f.id) ->> 'texto'), ' · ') into v_txt from _fd f where public.conta_recibida_repetida(f.id) is not null;
  if v_txt is not null then raise exception 'Frango · facturas de Drive: %', v_txt; end if;
  if exists (select 1 from _fd f join public.supplier_invoice i on i.id = f.id where i.status <> 'en_revision' or coalesce(i.vat_non_deductible, false) or coalesce(i.vat_deductible_pct, 100) <> 100 or i.journal_entry_id is not null
                or (select sum(x.base + x.vat_amount) from public.supplier_invoice_tax x where x.supplier_invoice_id = i.id) <> i.grand_total) then
    raise exception 'Frango · facturas de Drive: una factura no ha quedado como se ha leído.';
  end if;

  -- 2 · SU ASIENTO Y SU PAGO ----------------------------------------------------------------------------------------------
  for r in select * from _fd order by n loop
    v_prov := null; v_gasto := null; v_party := null; v_nombre := null;
    select s.name into v_nombre from public.supplier s where s.id = r.prov and s.account_id = v_c.account_id;
    select a.code into v_prov from public.company_account_link l join public.company_account a on a.id = l.company_account_id where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = r.prov::text and l.role = 'principal';
    select a.code into v_gasto from public.company_account_link l join public.company_account a on a.id = l.company_account_id where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = r.prov::text and l.role = 'gasto';
    select p.party_id into v_party from public.party_role p where p.account_id = v_c.account_id and p.role = 'supplier' and p.supplier_id = r.prov limit 1;
    if v_nombre is null or v_prov is null or v_gasto is null or v_party is null then raise exception 'Frango · facturas de Drive: a % le falta su cuenta, su gasto o su ficha.', r.numero; end if;

    v_lineas := jsonb_build_array(jsonb_build_object('cuenta', v_gasto, 'debe', r.b4 + r.b10 + r.b21, 'haber', 0, 'local_id', v_local, 'comun', false, 'documento', r.numero));
    for t in select x.tax_rate_id, x.base, x.vat_amount from public.supplier_invoice_tax x where x.supplier_invoice_id = r.id order by x.vat_pct loop
      v_472 := null;
      select a.code into v_472 from public.company_account_link l join public.company_account a on a.id = l.company_account_id
       where l.company_id = v_e and l.entity = 'tax_rate' and l.entity_id = t.tax_rate_id::text and l.role = 'soportado';
      if v_472 is null then raise exception 'Frango · facturas de Drive: falta la cuenta de un IVA de %.', r.numero; end if;
      v_lineas := v_lineas || jsonb_build_object('cuenta', v_472, 'debe', t.vat_amount, 'haber', 0, 'local_id', v_local, 'comun', false, 'documento', r.numero,
        'iva', jsonb_build_object('tipo_id', t.tax_rate_id, 'base', t.base, 'libro', 'received', 'deducible', 'yes', 'facturas', 1));
    end loop;
    v_lineas := v_lineas || jsonb_build_object('cuenta', v_prov, 'debe', 0, 'haber', r.total, 'local_id', v_local, 'comun', false, 'tercero_id', v_party, 'documento', r.numero);

    update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = r.id;
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 2, 'fecha', r.dia, 'concepto', format('Factura %s · %s', v_nombre, r.numero), 'source_type', 'supplier_invoice', 'source_id', r.id, 'confianza', 'seguro',
        'porque', 'Gasto por su tipo, IVA por tipo y el total a su cuenta.', 'party_id', v_party, 'documento', r.numero,
        'razones', jsonb_build_array(jsonb_build_object('decision', 'Encargo de Julio del 26/12', 'porque', 'No está en Cegid ni en Sumied: comprobado por número, proveedor, importe y fecha.'))),
      v_lineas, null, v_quien, null);
    v_entry := nullif(v_r ->> 'id', '')::uuid;
    if v_entry is null or coalesce((v_r ->> 'existente')::boolean, false) then raise exception 'Frango · facturas de Drive: el asiento de % no ha salido (%).', r.numero, v_r; end if;
    perform public._journal_entry_validar(v_entry, v_quien);

    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 4, 'fecha', r.dia, 'concepto', format('Pago en efectivo %s · %s', v_nombre, r.numero), 'source_type', 'manual', 'confianza', 'seguro',
        'porque', 'Encargo de Julio del 26/12. Compra de mostrador sin cargo en el banco: la justifica parte del efectivo que esperaba en la 55500002.', 'razones', '[]'::jsonb),
      jsonb_build_array(
        jsonb_build_object('cuenta', v_prov, 'debe', r.total, 'haber', 0, 'local_id', v_local, 'comun', false, 'tercero_id', v_party, 'documento', r.numero),
        jsonb_build_object('cuenta', '55500002', 'debe', 0, 'haber', r.total, 'local_id', v_local, 'comun', false, 'concepto', 'Efectivo justificado con la factura ' || r.numero)),
      null, v_quien, null);
    v_pago := nullif(v_r ->> 'id', '')::uuid;
    if v_pago is null or coalesce((v_r ->> 'existente')::boolean, false) then raise exception 'Frango · facturas de Drive: el pago de % no ha salido (%).', r.numero, v_r; end if;
    perform public._journal_entry_validar(v_pago, v_quien);

    insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by_name)
    values (v_c.account_id, v_e, r.id, r.dia, r.total, 'cash', 'En efectivo: se deduce de que no hay cargo en el banco', v_pago, v_quien);
    update public.supplier_invoice set status = 'pagada', paid_at = r.dia, paid_method = 'cash', paid_by_name = v_quien, payment_entry_id = v_pago, updated_at = now() where id = r.id;
    insert into public.supplier_invoice_payment_log (account_id, invoice_id, action, paid_at, paid_method, actor_name) values (v_c.account_id, r.id, 'paid', r.dia, 'cash', v_quien);
    insert into public.conta_respaldo_w8i3b8_frango (n, invoice_id, entry_id, pago_id, pdf, pagina) values (r.n, r.id, v_entry, v_pago, r.pdf, r.pagina);
  end loop;

  -- LO QUE HA SALIDO ------------------------------------------------------------------------------------------------------
  select count(*) into v_n from public.conta_respaldo_w8i3b8_frango b join _fd f on f.n = b.n
    join public.supplier_invoice i on i.id = b.invoice_id and i.status = 'pagada' and i.journal_entry_id = b.entry_id and i.payment_entry_id = b.pago_id
    join public.journal_entry j on j.id = b.entry_id and j.status = 'validado' and j.entry_date = f.dia
    join public.journal_entry p on p.id = b.pago_id and p.status = 'validado' and p.entry_date = f.dia
   where (select sum(x.amount) from public.supplier_invoice_payment x where x.invoice_id = i.id) = i.grand_total;
  if v_n <> 20 then raise exception 'Frango · facturas de Drive: bien quedan % y no 20.', v_n; end if;
  select string_agg(code || ' ' || mueve, ' · ' order by code) into v_txt from (
    select a.code, (sum(l.debit - l.credit) - coalesce((select s.saldo from _fd_saldo s where s.code = a.code), 0))::numeric(14,2) as mueve
      from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
     where l.company_id = v_e group by a.code) z where mueve <> 0;
  if v_txt is distinct from '47200004 1.55 · 47200010 27.30 · 47200021 20.63 · 55500002 -459.46 · 60000000 33.36 · 60200000 376.62' then
    raise exception 'Frango · facturas de Drive: las cuentas se mueven de otra forma: %', v_txt;
  end if;
  select count(distinct v.entry_id), sum(v.deductible_amount) into v_n, v_x from public.conta_respaldo_w8i3b8_frango b join public.vat_book_entry v on v.entry_id = b.entry_id and v.voided_at is null and v.book = 'received';
  if v_n <> 20 or v_x <> 49.48 then raise exception 'Frango · facturas de Drive: en el libro de recibidas hay % facturas y % de IVA.', v_n, v_x; end if;
  raise notice 'Frango · facturas de Drive: 20 contabilizadas y pagadas en efectivo (459,46; IVA 49,48).';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
