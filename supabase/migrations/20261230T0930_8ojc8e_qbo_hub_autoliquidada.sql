-- supabase/migrations/20261230T0930_8ojc8e_qbo_hub_autoliquidada.sql
-- cambia: public.journal_entry · prueba: supabase/staging/sql/20261230_8ojc8e_qbo_hub_autoliquidada_prueba.sql
-- cambia: public.journal_line · prueba: supabase/staging/sql/20261230_8ojc8e_qbo_hub_autoliquidada_prueba.sql
-- (En las dos solo se apaga y se enciende su candado de «inalterable» durante esta transacción, como la 20261223T1410.)
--
-- QBO · UNA COMPRA DE DICIEMBRE QUE ENTRÓ SIN SU INVERSIÓN DEL SUJETO PASIVO (30/12). Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF aquí (T11).
--
-- Es el asiento 2/26 (04/12, 300,00 €) de un proveedor canario que factura sin IVA. Todas las demás suyas están, en Sumied y en ERP10, con la 472 y la 477 por
-- lo mismo; esta se apuntó sola el 23/12 sin ellas. Por eso ERP10 no la admitía: es una factura sin su registro de IVA. Cambia:
--   1 · El asiento: dos apuntes más, 47200021 al debe y 47700021 al haber, 63,00 € cada uno. El gasto y lo que se debe al proveedor, igual (300,00 €).
--   2 · El libro de recibidas: su línea autoliquidada, la que escribe conta_vat_book_desde_asiento.
--   3 · La factura: su operación, «inversión del sujeto pasivo interior», como las demás suyas.
--   4 · La cadena de huellas, vuelta a encadenar desde ese asiento hasta el último, con la función de siempre.
--   5 · Su envío a ERP10 pasa de «asiento» a «recibida». Sigue parado: lo suelta otra tanda.
-- El 303 del 4T (sin presentar): 63,00 € más devengados y 63,00 € más a deducir. El resultado no cambia.
--
-- PARA, sin tocar nada, si el asiento, la factura o el envío no son los medidos el 30/12, si el 303 del 4T ya está presentado, o si la cadena o el 303 no cuadran.
--
-- autorizo: 20261230T0930_8ojc8e_qbo_hub_autoliquidada.sql (Julio, 30/12 7:57: «hacerlo en sumied y que pase a cegid»; 19/12 17:58: los hilos aplican solos).
-- destruye: update en journal_entry (las huellas), journal_line (la posición de un apunte), supplier_invoice y conta_erp10_envio. Con su respaldo
-- (conta_respaldo_8ojc8e_hub) para la vuelta atrás. Nada en el camino del pedido. Nada se envía a clientes.
-- Vuelta atrás: supabase/vuelta-atras/20261230T0930_8ojc8e_qbo_hub_autoliquidada.down.sql

create table if not exists public.conta_respaldo_8ojc8e_hub (
  tabla  text not null,
  fila   text not null,
  antes  jsonb,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_8ojc8e_hub is
  'QBO · la compra de diciembre sin su inversión del sujeto pasivo (30/12): cómo estaba, antes de la 20261230T0930, lo que cambia: para la vuelta atrás.';
alter table public.conta_respaldo_8ojc8e_hub enable row level security;
revoke all on public.conta_respaldo_8ojc8e_hub from public, anon, authenticated;

-- Los candados, en el orden de quien contabiliza (como la 20261223T1410).
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
lock table public.journal_entry, public.journal_line in share row exclusive mode;
select pg_advisory_xact_lock(hashtextextended('journal_entry_numero:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_as    constant uuid := '709c6ad6-3d2a-437f-842d-dac38f1dbad3';
  v_env   constant uuid := '3e314b08-44a3-4310-9895-093860aadcbd';
  v_isp   constant uuid := (select id from public.tax_rate where code = 'isp' and is_system and rate = 21 and treatment = 'reverse_charge' and valid_to is null);
  v_472   constant uuid := (select id from public.company_account where company_id = v_e and code = '47200021');
  v_477   constant uuid := (select id from public.company_account where company_id = v_e and code = '47700021');
  v_j public.journal_entry; v_i public.supplier_invoice; v_v public.conta_erp10_envio;
  r record; v_prev text; v_303 jsonb; v_303d jsonb; v_c jsonb; v_d jsonb; v_lineas text; v_n int;
  v_otras_e text; v_otras_l text; v_otras_v text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'QBO 2/26 · 0930: sin la empresa de QBO (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_8ojc8e_hub) then
    raise exception 'QBO 2/26 · 0930: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;
  if v_isp is null or v_472 is null or v_477 is null then
    raise exception 'QBO 2/26 · 0930: no encuentro el tipo de una autoliquidada o sus cuentas. No se toca nada.';
  end if;
  if public.conta_iva_presentado(v_e, date '2026-10-01') is not null then
    raise exception 'QBO 2/26 · 0930: Sumied ya tiene presentado el 303 del 4T de 2026. No se toca nada.';
  end if;

  -- Que sea el medido. -----------------------------------------------------------------------------------------------------
  select * into v_j from public.journal_entry where id = v_as and company_id = v_e;
  select * into v_i from public.supplier_invoice where journal_entry_id = v_as and company_id = v_e;
  select * into v_v from public.conta_erp10_envio where id = v_env and entry_id = v_as;
  select string_agg(l.position || ':' || c.code || ':' || l.debit || ':' || l.credit || ':' || coalesce(l.vat_book, '-'), ' ' order by l.position) into v_lineas
    from public.journal_line l join public.company_account c on c.id = l.company_account_id where l.entry_id = v_as;
  if v_j.id is null or v_j.series <> 2 or v_j.number <> 26 or v_j.entry_date <> date '2026-12-04' or v_j.status <> 'validado' or v_j.voided_at is not null
     or v_j.source_type <> 'supplier_invoice' or v_j.source_id is distinct from v_i.id or v_j.chain_seq is null
     or v_lineas is distinct from '1:62900003:300.00:0.00:- 2:40000017:0.00:300.00:-'
     or v_i.tax_base_total <> 300 or v_i.tax_total <> 0 or v_i.grand_total <> 300 or v_i.vat_operation is not null
     or exists (select 1 from public.vat_book_entry where entry_id = v_as) then
    raise exception 'QBO 2/26 · 0930: el asiento o la factura no son los medidos el 30/12 (%). No se toca nada.', v_lineas;
  end if;
  if v_v.id is null or v_v.estado <> 'no_pudo' or v_v.clase <> 'asiento' or v_v.erp10_documento is not null or v_v.alta_pedida_en is not null then
    raise exception 'QBO 2/26 · 0930: su envío a ERP10 no está parado como el 30/12. No se toca nada.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO 2/26 · 0930: la cadena de huellas de los asientos no cuadra antes de empezar. No se toca nada.';
  end if;
  v_303 := public.conta_impuesto_303_desde_libro(v_e, 2026, '4T');

  -- Lo demás, para ver al final que no se ha movido.
  select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.chain_seq >= v_j.chain_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
    into v_otras_e from public.journal_entry e where e.company_id = v_e;
  select md5(coalesce(string_agg(md5(to_jsonb(l)::text), '' order by l.id), '')) into v_otras_l from public.journal_line l where l.company_id = v_e and l.entry_id <> v_as;
  select md5(coalesce(string_agg(md5(to_jsonb(v)::text), '' order by v.id), '')) into v_otras_v from public.vat_book_entry v where v.company_id = v_e;

  -- EL RESPALDO. ----------------------------------------------------------------------------------------------------------
  insert into public.conta_respaldo_8ojc8e_hub (tabla, fila, antes)
  select 'journal_line', l.id::text, jsonb_build_object('position', l.position) from public.journal_line l where l.entry_id = v_as and l.position = 2;
  insert into public.conta_respaldo_8ojc8e_hub (tabla, fila, antes) values
    ('supplier_invoice', v_i.id::text, jsonb_build_object('vat_operation', v_i.vat_operation)),
    ('conta_erp10_envio', v_env::text, jsonb_build_object('clase', v_v.clase, 'motivo', v_v.motivo));
  insert into public.conta_respaldo_8ojc8e_hub (tabla, fila, antes)
  select 'journal_entry', e.id::text, jsonb_build_object('chain_seq', e.chain_seq, 'prev_hash', e.prev_hash, 'hash', e.hash)
    from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_j.chain_seq;

  -- 1 · EL ASIENTO, en el orden en que lo escribe Sumied (gasto, 472, 477, proveedor). ----------------------------------------
  update public.journal_line set position = 4 where entry_id = v_as and position = 2;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, tax_rate_id, tax_base, vat_book, vat_deductible, document_ref)
  values (v_acc, v_e, v_as, 2, v_472, 63, 0, v_isp, 300, 'received', 'yes', v_j.document_ref),
         (v_acc, v_e, v_as, 3, v_477, 0, 63, null, null, null, null, v_j.document_ref);
  -- 2 · EL LIBRO, con la función de siempre.
  v_n := public.conta_vat_book_desde_asiento(v_as);
  -- 3 · LA FACTURA.
  update public.supplier_invoice set vat_operation = 'isp_interior' where id = v_i.id;
  -- 4 · LA CADENA.
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_j.chain_seq order by chain_seq desc limit 1;
  for r in select o.id from public.journal_entry o where o.company_id = v_e and o.chain_seq >= v_j.chain_seq order by o.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  -- 5 · EL ENVÍO: es una recibida. Sigue parado.
  update public.conta_erp10_envio set clase = 'recibida', motivo = 'Ya tiene su registro de IVA (30/12). Espera su turno.' where id = v_env;

  -- LA COMPROBACIÓN. ------------------------------------------------------------------------------------------------------
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO 2/26 · 0930 · comprobación: la cadena de huellas no cuadra después. No se cambia nada.';
  end if;
  if (select sum(debit) - sum(credit) from public.journal_line where entry_id = v_as) <> 0 then
    raise exception 'QBO 2/26 · 0930 · comprobación: el asiento no cuadra. No se cambia nada.';
  end if;
  if v_n <> 1 or not exists (select 1 from public.vat_book_entry where entry_id = v_as and book = 'received' and reverse_charge and qualification = 'S2' and operation_key = '01'
       and tax_base = 300 and tax_amount = 63 and deductible_amount = 63 and issue_date = date '2026-12-04' and received_date between date '2026-10-01' and date '2026-12-31') then
    raise exception 'QBO 2/26 · 0930 · comprobación: su línea del libro no es la que toca. No se cambia nada.';
  end if;
  v_303d := public.conta_impuesto_303_desde_libro(v_e, 2026, '4T');
  v_c := v_303->'casillas'; v_d := v_303d->'casillas';
  if (v_303d->>'27')::numeric - (v_303->>'27')::numeric <> 63 or (v_303d->>'45')::numeric - (v_303->>'45')::numeric <> 63 or (v_303d->>'46')::numeric <> (v_303->>'46')::numeric
     or exists (select 1 from (values ('12', 300), ('13', 63), ('28', 300), ('29', 63)) q(caja, mas)
                 where coalesce((v_d->>q.caja)::numeric, 0) - coalesce((v_c->>q.caja)::numeric, 0) <> q.mas)
     or v_d - array['12', '13', '28', '29'] is distinct from v_c - array['12', '13', '28', '29'] then
    raise exception 'QBO 2/26 · 0930 · comprobación: el 303 del 4T no se mueve como debe: % → %. No se cambia nada.', v_303, v_303d;
  end if;
  if (select md5(coalesce(string_agg(md5((to_jsonb(e) - 'updated_at' - case when e.chain_seq >= v_j.chain_seq then array['hash', 'prev_hash'] else '{}'::text[] end)::text), '' order by e.id), ''))
        from public.journal_entry e where e.company_id = v_e) <> v_otras_e
     or (select md5(coalesce(string_agg(md5(to_jsonb(l)::text), '' order by l.id), '')) from public.journal_line l where l.company_id = v_e and l.entry_id <> v_as) <> v_otras_l
     or (select md5(coalesce(string_agg(md5(to_jsonb(v)::text), '' order by v.id), '')) from public.vat_book_entry v where v.company_id = v_e and v.entry_id <> v_as) <> v_otras_v then
    raise exception 'QBO 2/26 · 0930 · comprobación: se ha movido algo que no es de esta compra. No se cambia nada.';
  end if;

  raise notice 'QBO 2/26 · 0930: la compra, autoliquidada (63,00 € devengados y a deducir); el 303 del 4T sigue en %; % asientos vueltos a encadenar desde el %.',
    v_303d->>'46', (select count(*) from public.conta_respaldo_8ojc8e_hub where tabla = 'journal_entry'), v_j.chain_seq;
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;
