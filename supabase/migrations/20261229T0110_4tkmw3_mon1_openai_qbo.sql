-- supabase/migrations/20261229T0110_4tkmw3_mon1_openai_qbo.sql
--
-- MON1 · LAS FACTURAS DE OPENAI DE QBO, LISTAS (Julio, 28/12: «si corrigelo»). Solo la empresa de QBO (58e574ec-…). OpenAI factura en dólares y desde Estados Unidos
-- (visto en los cuatro PDF el 28/12: 20,00 USD, «Tax to be paid on reverse charge basis»), y Sumied las tenía en euros y como operaciones interiores.
--
-- Qué hace:
--   1 · La ficha del proveedor, la única que hay: de Estados Unidos, con número de fuera. Con eso su IVA lo declara quien compra: 21 % repercutido y soportado, resultado 0.
--       La comparten otras tres empresas de la cuenta: sus libros, su 303, su 347 y su 349 se miden antes y después (la cuenta de la tanda) y no se mueven.
--   2 · La 0024 (25/09), que se apartó al llegar por ser de antes del 01/11, entra como factura desde su mismo documento y su misma lectura: no se vuelve a leer.
--   3 · Las cuatro, en dólares (20,00 USD) y como operación de fuera de la UE.
--   4 · La 0024 y la 0025, con lo que cobró la tarjeta de QBO: 18,31 € y 18,59 € (asientos 3/155 y 3/160). Son de antes del inicio de QBO en Sumied: se dice que son
--       nuevas, porque no están en Cegid ni en Sumied. Irán al 01/11/2026, como sus pagos, sin tocar nada anterior.
--   5 · La 0026 y la 0027 se quedan esperando sus euros, del extracto de diciembre: no se pueden contabilizar por 20,00.
-- NO contabiliza ninguna: lo hace una persona. Si alguna factura de OpenAI de esas cuatro ya estuviera en la subcuenta del proveedor, se para entera.
--
-- autorizo: 20261229T0110_4tkmw3_mon1_openai_qbo.sql (Julio, 28/12: «si corrigelo»).
-- destruye: update en supplier, supplier_invoice, supplier_invoice_tax, supplier_invoice_line y document_inbox. Con su respaldo (conta_respaldo_4tkmw3_openai).
-- Nada en el camino del pedido; nada va a clientes ni a Cegid.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0110_4tkmw3_mon1_openai_qbo.down.sql

create table if not exists public.conta_respaldo_4tkmw3_openai (
  tabla text not null, id uuid not null, antes jsonb, at timestamptz not null default now(), primary key (tabla, id)
);
comment on table public.conta_respaldo_4tkmw3_openai is
  'MON1 (28/12) · las filas de OpenAI de QBO como estaban antes de la 20261229T0110; «antes» vacío, la factura que se creó. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_4tkmw3_openai enable row level security;
revoke all on public.conta_respaldo_4tkmw3_openai from public, anon, authenticated;

do $$
declare
  q constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  prov constant uuid := 'c6075f48-5dec-410b-9cb2-ea44adb425b0';
  llegada constant uuid := '3ca3ec34-401d-4c33-bedc-dcf6ae5246c9'; sesion constant uuid := 'c83079d1-212b-4576-a7da-4d48414e6951';
  quien constant text := 'Sumied (extracto de la tarjeta)';
  v_acc uuid; v_24 uuid; x record; r jsonb; n int;
begin
  select account_id into v_acc from public.company where id = q;
  if v_acc is null then raise notice 'MON1: la empresa de QBO no está en esta base: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_4tkmw3_openai) then raise notice 'MON1: ya se pasó.'; return; end if;

  -- Regla de oro: ninguna de las cuatro está ya en la subcuenta de OpenAI (al haber), ni en lo que Cegid tiene retenido.
  select count(*) into n from public.journal_entry e join public.journal_line l on l.entry_id = e.id join public.company_account a on a.id = l.company_account_id
   where e.account_id = v_acc and e.company_id = q and e.status in ('propuesto', 'borrador', 'validado') and e.entry_date >= date '2026-10-02' and a.code = '40000033' and l.credit > 0;
  if n > 0 then raise exception 'MON1: hay % factura(s) de OpenAI ya contabilizada(s) desde octubre: míralo antes.', n; end if;
  if exists (select 1 from public.conta_erp10_traida_sola_doc d where d.company_id = q and d.tercero ~* 'openai' and d.fecha >= date '2026-10-02') then
    raise exception 'MON1: Cegid tiene un documento de OpenAI retenido: míralo antes.';
  end if;

  -- 1 · La ficha.
  insert into public.conta_respaldo_4tkmw3_openai (tabla, id, antes)
  select 'supplier', s.id, jsonb_build_object('country_code', s.country_code, 'tax_id_type', s.tax_id_type) from public.supplier s
   where s.id = prov and s.account_id = v_acc and s.country_code = 'ES' and s.tax_id_type is null and s.vat_regime is null;
  if not found then raise exception 'MON1: la ficha de OpenAI ya no está como se midió.'; end if;
  update public.supplier set country_code = 'US', tax_id_type = 'foreign' where id = prov;

  -- 2 · La 0024, desde su documento (la función de siempre: mira antes si está repetida).
  if exists (select 1 from public.document_inbox d where d.id = llegada and d.company_id = q and d.status = 'descartado' and d.supplier_invoice_id is null) then
    insert into public.conta_respaldo_4tkmw3_openai (tabla, id, antes)
    select 'document_inbox', d.id, jsonb_build_object('status', d.status, 'reason', d.reason) from public.document_inbox d where d.id = llegada;
    perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
    r := public.conta_factura_desde_lectura(llegada, sesion);
    perform set_config('request.jwt.claims', '', true);
    v_24 := (r ->> 'factura_id')::uuid;
    if r ->> 'estado' is distinct from 'factura' or v_24 is null then raise exception 'MON1: la 0024 no ha entrado: %', r; end if;
    insert into public.conta_respaldo_4tkmw3_openai (tabla, id, antes) values ('supplier_invoice', v_24, null);
  else
    raise exception 'MON1: el documento de la 0024 ya no está como se midió.';
  end if;

  -- 3 · Las cuatro, en dólares y de fuera de la UE.
  for x in select v.* from public.supplier_invoice v where v.company_id = q and v.supplier_id = prov
              and v.id in (v_24, '7c37c629-c4e6-4414-8090-46348695060a', '1c3f4512-c5a6-45a7-b6a3-d35a029fb1b1', 'ea0dd606-3ddc-439e-9b1e-f4ca79c4030d') for update loop
    if x.status not in ('en_revision', 'aprobada') or x.discarded_at is not null or x.journal_entry_id is not null or x.grand_total is distinct from 20.00 or exists (select 1 from public.conta_recibida_moneda m where m.invoice_id = x.id)
       or exists (select 1 from public.journal_entry e where e.account_id = v_acc and e.source_type = 'supplier_invoice' and e.source_id = x.id) then
      raise exception 'MON1: la % ya no está como se midió.', x.invoice_number;
    end if;
    insert into public.conta_respaldo_4tkmw3_openai (tabla, id, antes)
    values ('supplier_invoice', x.id, jsonb_build_object('notes', x.notes, 'vat_operation', x.vat_operation)) on conflict do nothing;
    insert into public.conta_recibida_moneda (invoice_id, account_id, currency, original_total) values (x.id, v_acc, 'USD', 20.00);
    update public.supplier_invoice set vat_operation = 'fuera_ue', updated_at = now() where id = x.id;
  end loop;
  select count(*) into n from public.supplier_invoice v join public.conta_recibida_moneda m on m.invoice_id = v.id where v.company_id = q and v.supplier_id = prov and m.currency = 'USD';
  if n <> 4 then raise exception 'MON1: esperaba cuatro facturas de OpenAI en dólares y hay %.', n; end if;

  -- 4 · Lo que cobró la tarjeta, y que son nuevas (no están en Cegid ni en Sumied).
  for x in select * from (values (v_24, 18.31, '25/09/2026'), ('7c37c629-c4e6-4414-8090-46348695060a'::uuid, 18.59, '25/10/2026')) y(id, euros, dia) loop
    if not exists (select 1 from public.journal_entry e join public.journal_line l on l.entry_id = e.id join public.company_account a on a.id = l.company_account_id
                    where e.company_id = q and e.status = 'validado' and a.code = '40000033' and l.debit = x.euros) then
      raise exception 'MON1: no encuentro el pago de % € en la subcuenta de OpenAI.', x.euros;
    end if;
    perform public._conta_recibida_en_euros(x.id, x.euros, quien);
    update public.supplier_invoice
       set before_start_answer = 'es_nueva', before_start_answered_at = now(), before_start_answered_by_name = 'Sumied (no está en Cegid)',
           notes = format('La factura pone 20,00 USD; la tarjeta cobró %s € el %s.', replace(x.euros::text, '.', ','), x.dia), updated_at = now()
     where id = x.id;
  end loop;
  perform public._conta_motivo_al_dia(v.id) from public.supplier_invoice v join public.conta_recibida_moneda m on m.invoice_id = v.id where v.company_id = q and v.supplier_id = prov and m.currency = 'USD';
end $$;

-- Lo que hacen solos los disparadores aplazados con la que acaba de entrar (e04_pasar_sola, r14_proveedor_solo) pasa aquí dentro, no al cerrar la transacción: así se
-- comprueba, y el ensayo de la vuelta atrás puede tocar la tabla.
set constraints all immediate;
do $$
declare v_mal text;
begin
  select string_agg(v.invoice_number || ' ' || v.grand_total, ', ') into v_mal
    from public.conta_respaldo_4tkmw3_openai z join public.supplier_invoice v on v.id = z.id
   where z.tabla = 'supplier_invoice'
     and (v.company_id <> '58e574ec-012a-4483-9f5b-3501cc023ba4' or v.journal_entry_id is not null or v.status not in ('en_revision', 'aprobada') or v.discarded_at is not null or v.vat_operation is distinct from 'fuera_ue' or not exists (select 1 from public.conta_recibida_moneda m where m.invoice_id = v.id and m.currency = 'USD')
          or v.grand_total is distinct from case right(v.invoice_number, 4) when '0024' then 18.31 when '0025' then 18.59 else 20.00 end
          or exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id));
  if v_mal is not null then raise exception 'MON1: no han quedado como tenían que quedar: %', v_mal; end if;
end $$;
