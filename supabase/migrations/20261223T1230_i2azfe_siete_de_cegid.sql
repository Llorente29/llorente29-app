-- supabase/migrations/20261223T1230_i2azfe_siete_de_cegid.sql
--
-- QBO · LAS 7 FACTURAS QUE SOLO ESTABAN EN LA FACTURACIÓN DE CEGID (22/12). Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF ni
-- conceptos aquí (T11): se leen de la base (conta_cegid_factura, party y customer_fiscal).
--
-- De dónde salen: se hicieron en la facturación de Cegid (DiezREC) el 17/11, el 27/11 y el 10/12 y nadie las pasó a la contabilidad (ERP10).
-- Sumied copia la contabilidad, así que tampoco las tiene. Los cobros de seis sí están, en Sumied y en ERP10, y dejan a esos clientes con
-- saldo a favor. Julio, 22/12 22:29: «arreglalo».
--
-- Qué hace: las 7 entran como emitidas de Sumied con SU número, fecha, líneas e importes (los de la facturación de Cegid), como lo hace
-- conta_venta_emitir (las mismas piezas: cifras, apuntes, asiento, libro y huella), pero sin pedir número nuevo ni mover ningún contador:
--   2026/1/2745 a 2749 (17/11), 2026/4/12 (27/11, exenta) y el abono 2026/2/37 (10/12), que corrige la 2026/1/2242.
--   · Su asiento validado (serie 1) y su línea del libro de emitidas: +301,20 € de IVA del 4T de 2026, sin presentar.
--   · El cobro de las seis, enlazado al asiento que ya existe: no se crea ningún asiento de cobro.
--   · Las cuentas 43001262 y 43001263, enlazadas a la ficha de su cliente (no lo estaban).
--   · Las series 4 y 5 de Sumied salen en la serie 1 de emitidas de ERP10, donde están todas las suyas (hasta ahora, solo la 3).
-- Salen solas a ERP10 cuando tienen su PDF, menos la 2026/4/12: la conexión de ERP10 no admite una venta exenta y se mete a mano.
-- NADA se envía a ningún cliente.
--
-- PARA, sin tocar nada, si algo no es lo medido el 22/12: el importe, la fecha o el cliente en la copia de Cegid; un número ya usado en
-- Sumied o recién traído de ERP10; un NIF distinto; un mes cerrado o con el IVA presentado; un cobro que no es por ese importe o ya enlazado; la
-- factura que corrige el abono; o la cadena de huellas.
--
-- autorizo: 20261223T1230_i2azfe_siete_de_cegid.sql (completa lo que ella misma añade: la factura al emitirla y su línea del libro).
-- Solo añade (y una clave en conta_erp10_salida_empresa.series_erp10). Con su respaldo (conta_respaldo_i2azfe_siete). Nada en el camino del
-- pedido. Vuelta atrás: supabase/vuelta-atras/20261223T1230_i2azfe_siete_de_cegid.down.sql

create table if not exists public.conta_respaldo_i2azfe_siete (
  tabla  text not null,
  fila   text not null,
  antes  jsonb,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_i2azfe_siete is
  'QBO · las 7 facturas que solo estaban en la facturación de Cegid (22/12): lo que añade y lo que cambia la 20261223T1230, para su vuelta atrás. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_i2azfe_siete enable row level security;
revoke all on public.conta_respaldo_i2azfe_siete from public, anon, authenticated;

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Sumied (de la facturación de Cegid)';
  v_orig  constant uuid := 'fd50b138-455a-4b34-ae79-e039d503fe4a';
  v_acc uuid; v_emisor text; v_iva uuid; v_exento uuid; v_705 uuid; v_705ex uuid;
  r record; c public.conta_cegid_factura; o public.customer_invoice; v_id uuid; v_cli jsonb; v_cifras jsonb; v_r jsonb; v_entry uuid; v_val jsonb; v_prev text; v_hash text; v_n int; v_pago uuid;
  v_iva_antes numeric; v_apuntes_antes text; v_firma uuid; v_claims text; v_activa text;
begin
  select account_id, tax_id into v_acc, v_emisor from public.company where id = v_e;
  if v_acc is null then raise notice 'QBO · las 7 de Cegid: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_i2azfe_siete) then raise exception 'QBO · las 7 de Cegid: ya se aplicó (el respaldo tiene filas). No se cambia nada.'; end if;

  create temp table _i2_siete on commit drop as
  select * from (values
    (1, '1', 2745, date '2026-11-17', 1262, '98031ef0-a398-4221-a4ad-e0e6ebae7bf9'::uuid, '43001262', 900.00,  189.00, '28311146-97bd-49b9-bd33-cf98754c9681'::uuid, 'Banco'),
    (2, '1', 2746, date '2026-11-17', 159,  'e4b4dbcf-576d-449e-bee1-a2dac2835435'::uuid, '43000159', 444.30,  93.30,  '7b602b2a-0c9a-4ae6-9da3-efa43e72b3ad'::uuid, 'Banco'),
    (3, '1', 2747, date '2026-11-17', 1263, '944a5e29-d52d-4685-b0a4-983d3091b9ee'::uuid, '43001263', 40.00,   8.40,   '034bb904-a70e-4778-89a6-21b68f1f006f'::uuid, 'Tarjeta'),
    (4, '1', 2748, date '2026-11-17', 1263, '944a5e29-d52d-4685-b0a4-983d3091b9ee'::uuid, '43001263', 50.00,   10.50,  'a0edc3d7-763d-400b-81f7-02585fbb5840'::uuid, 'Tarjeta'),
    (5, '1', 2749, date '2026-11-17', 341,  'a31db703-9467-4e93-8872-e5267cca7077'::uuid, '43000341', 40.00,   8.40,   '010293c5-2715-42fe-903b-9a0ecd44e952'::uuid, 'Tarjeta'),
    (6, '4', 12,   date '2026-11-27', 718,  '4c2e25d9-8e5a-49d6-b023-628e7da6ff07'::uuid, '43000718', 244.38,  0.00,   '189eb5e4-b269-457f-ac13-5248ad50d9fa'::uuid, 'Banco'),
    (7, '2', 37,   date '2026-12-10', 447,  '2826bd31-200f-40bc-b109-b131b42e8099'::uuid, '43000447', -40.00,  -8.40,  null::uuid, null)
  ) t(n, serie, numero, dia, cliente, party_id, cuenta, base, iva, cobro, metodo);

  -- Nadie numera ni emite en estas series mientras tanto (el cerrojo de conta_venta_emitir), ni valida asientos.
  perform pg_advisory_xact_lock(hashtextextended('conta_qbo_numerar:' || v_e || ':' || s || ':2026', 0)) from unnest(array['1', '2', '4']) s;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  select id into strict v_iva from public.tax_rate where code = 'iva_general' and is_system and rate = 21 and treatment = 'taxed' and valid_to is null;
  select id into strict v_exento from public.tax_rate where id in (select l.tax_rate_id from public.journal_line l join public.company_account a on a.id = l.company_account_id
    where l.company_id = v_e and a.code = '70500002' and l.vat_book = 'issued') and treatment = 'exempt' and is_system;
  select id into strict v_705 from public.company_account where company_id = v_e and code = '70500000';
  select id into strict v_705ex from public.company_account where company_id = v_e and code = '70500002';

  -- Al emitir, el disparador de Verifactu mira si la empresa lo usa (no lo usa: aquí se comprueba) y pide sesión de la cuenta: la de quien
  -- encendió la salida a ERP10, como conta_qbo_solo_como, solo en ese paso. Lo que se escribe lo firma v_quien.
  if exists (select 1 from public.verifactu_empresa where company_id = v_e and modo <> 'apagado') then raise exception 'QBO · las 7 de Cegid: Verifactu está encendido: una factura con fecha de antes no se puede registrar. No se cambia nada.'; end if;
  select z.cambiado_por into v_firma from public.conta_erp10_salida_empresa z join public.user_profiles u on u.user_id = z.cambiado_por and u.account_id = v_acc and u.active and u.role in ('admin', 'manager')
   where z.company_id = v_e;
  if v_firma is null then raise exception 'QBO · las 7 de Cegid: quien encendió la salida a ERP10 ya no es administrador ni encargado. No se cambia nada.'; end if;

  -- Antes de tocar nada, que todo sea lo medido.
  if public._conta_cadena_rota(v_e) <> 0 then raise exception 'QBO · las 7 de Cegid: la cadena de huellas no cuadra antes de empezar. No se cambia nada.'; end if;
  for r in select * from _i2_siete order by n loop
    select * into c from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie = r.serie and f.codigo = r.numero;
    if c.company_id is null or c.fecha_cegid <> to_char(r.dia, 'YYYYMMDD')::bigint or c.cliente <> r.cliente or c.base <> r.base or c.iva <> r.iva
       or c.total <> r.base + r.iva or coalesce(c.retencion, 0) <> 0
       or (select sum((l->>'importe')::numeric) from jsonb_array_elements(c.lineas) l) is distinct from r.base then
      raise exception 'QBO · las 7 de Cegid: la 2026/%/% no está en la copia de Cegid como se midió. No se cambia nada.', r.serie, r.numero;
    end if;
    if exists (select 1 from public.customer_invoice i where i.company_id = v_e and (i.number_text = format('2026/%s/%s', r.serie, r.numero)
                 or (i.series_code in (r.serie, '2026' || r.serie) and i.fiscal_year = 2026 and i.number = r.numero)))
       -- «numero» es el documento de ERP10 (serie/documento); el de la factura va en «factura». Uno en espera aún no dice de qué factura es.
       or exists (select 1 from public.conta_erp10_traida_sola_doc d where d.company_id = v_e and (d.estado = 'espera' or public.conta_clave_numero(d.factura) in
                    (public.conta_clave_numero(format('2026/%s/%s', r.serie, r.numero)), public.conta_clave_numero(format('%s/%s', r.serie, r.numero))))) then
      raise exception 'QBO · las 7 de Cegid: la 2026/%/% ya está en Sumied, viene de ERP10 o hay algo de ERP10 en espera de entrar. No se cambia nada.', r.serie, r.numero;
    end if;
    if not exists (select 1 from public.party p where p.id = r.party_id and p.account_id = v_acc and coalesce(btrim(p.tax_id), '') <> ''
                     and upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(c.nif, '[^A-Za-z0-9]', '', 'g'))) then
      raise exception 'QBO · las 7 de Cegid: el NIF de la 2026/%/% no es el de su ficha. No se cambia nada.', r.serie, r.numero;
    end if;
    if not exists (select 1 from public.company_account a where a.company_id = v_e and a.code = r.cuenta)
       or exists (select 1 from public.company_account_link k join public.company_account a on a.id = k.company_account_id where k.company_id = v_e and k.entity = 'customer' and k.role = 'principal'
                   and ((k.entity_id = r.party_id::text and a.code <> r.cuenta) or (a.code = r.cuenta and k.entity_id <> r.party_id::text))) then
      raise exception 'QBO · las 7 de Cegid: la cuenta % no es la del cliente de la 2026/%/%. No se cambia nada.', r.cuenta, r.serie, r.numero;
    end if;
    if public.conta_iva_presentado(v_e, r.dia) is not null or public.conta_mes_cerrado(v_e, r.dia) then
      raise exception 'QBO · las 7 de Cegid: % está cerrado o con su IVA presentado. No se cambia nada.', to_char(r.dia, 'MM/YYYY');
    end if;
    if r.cobro is not null and (
         not exists (select 1 from public.journal_entry j join public.conta_erp10_cobro_asiento a on a.entry_id = j.id and a.company_id = v_e
                      where j.id = r.cobro and j.company_id = v_e and j.status = 'validado' and a.importe = r.base + r.iva and a.factura_id is null
                        and split_part(a.concepto, '-', 1) = format('2026/%s/%s', r.serie, r.numero))
         or (select sum(l.credit - l.debit) from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = r.cobro and a.code = r.cuenta) is distinct from r.base + r.iva
         or exists (select 1 from public.customer_invoice_payment p where p.entry_id = r.cobro)) then
      raise exception 'QBO · las 7 de Cegid: el cobro de la 2026/%/% no es el medido o ya es de otra factura. No se cambia nada.', r.serie, r.numero;
    end if;
  end loop;
  select * into o from public.customer_invoice where id = v_orig for update;
  if o.id is null or o.company_id <> v_e or o.number_text <> '2026/1/2242' or o.status <> 'emitida' or o.total <> 48.40 or o.base <> 40
     or o.party_id <> (select party_id from _i2_siete where n = 7) or exists (select 1 from public.customer_invoice_line where invoice_id = v_orig)
     or exists (select 1 from public.customer_invoice x where x.corrects_id = v_orig) then
    raise exception 'QBO · las 7 de Cegid: la 2026/1/2242, que corrige el abono, no está como se midió. No se cambia nada.';
  end if;
  if (select series_erp10->'emitidas' from public.conta_erp10_salida_empresa where company_id = v_e) is distinct from '{"3": "1"}'::jsonb then
    raise exception 'QBO · las 7 de Cegid: las series de emitidas hacia ERP10 no son las medidas. No se cambia nada.';
  end if;
  select coalesce(sum(tax_amount), 0) into v_iva_antes from public.vat_book_entry where company_id = v_e and book = 'issued' and voided_at is null and issue_date between '2026-10-01' and '2026-12-31';
  select md5(coalesce(string_agg(l.id::text || l.debit || l.credit || l.company_account_id, '' order by l.id), '')) into v_apuntes_antes from public.journal_line l where l.company_id = v_e and l.created_at < now();

  -- Las dos cuentas que no estaban enlazadas a su cliente.
  with x as (
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    select distinct v_acc, v_e, a.id, 'customer', s.party_id::text, 'principal', 'manual'
      from _i2_siete s join public.company_account a on a.company_id = v_e and a.code = s.cuenta
     where not exists (select 1 from public.company_account_link k where k.company_id = v_e and k.entity = 'customer' and k.role = 'principal' and k.entity_id = s.party_id::text)
    returning id)
  insert into public.conta_respaldo_i2azfe_siete (tabla, fila) select 'añadido:company_account_link', id::text from x;

  for r in select * from _i2_siete order by n loop
    select * into c from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie = r.serie and f.codigo = r.numero;
    -- Su cliente, como lo escribe conta_venta_guardar.
    select jsonb_strip_nulls(jsonb_build_object('nombre', coalesce(f.legal_name, p.name), 'nif', p.tax_id, 'tipo_nif', f.tax_id_type, 'pais', coalesce(f.country_code, 'ES'),
             'calle', f.fiscal_street, 'cp', f.fiscal_postal_code, 'ciudad', f.fiscal_city, 'provincia', f.fiscal_province, 'nif_comprobado', f.tax_id_check_status = 'valid'))
      into v_cli from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.id = r.party_id;
    insert into public.customer_invoice (account_id, company_id, status, doc_type, origin, series_code, issue_date, due_date, party_id, customer, correction_kind, corrects_id, correction_reason, created_by_name)
    values (v_acc, v_e, 'borrador', case when r.serie = '2' then 'rectificativa' else 'factura' end, 'a_mano', r.serie, r.dia, r.dia, r.party_id, v_cli,
            case when r.serie = '2' then 'importes' end, case when r.serie = '2' then v_orig end, case when r.serie = '2' then 'Devolución del importe de la factura' end, v_quien)
    returning id into v_id;
    insert into public.conta_respaldo_i2azfe_siete (tabla, fila) values ('añadido:customer_invoice', v_id::text);
    insert into public.customer_invoice_line (account_id, company_id, invoice_id, position, concept, quantity, unit_price, discount_pct, tax_rate_id, tax_pct, revenue_account_id, amount)
    select v_acc, v_e, v_id, i::int, btrim(l->>'tituloConcepto'), 1, (l->>'importe')::numeric, 0, case when r.iva = 0 then v_exento else v_iva end, case when r.iva = 0 then 0 else 21 end,
           case when r.iva = 0 then v_705ex else v_705 end, (l->>'importe')::numeric
      from jsonb_array_elements(c.lineas) with ordinality t(l, i);
    -- Sin IVA, con su porqué: exenta del art. 20 (E1).
    if r.iva = 0 then
      insert into public.verifactu_operacion (invoice_id, account_id, company_id, exenta, clave_regimen, updated_by_name) values (v_id, v_acc, v_e, 'E1', '01', v_quien);
    end if;
    v_cifras := case when r.serie = '2' then public._conta_venta_diferencia(v_id) else public._conta_venta_cifras(v_id) end;
    if (v_cifras->>'base')::numeric <> r.base or (v_cifras->>'iva')::numeric <> r.iva or (v_cifras->>'total')::numeric <> c.total
       or (v_cifras->>'recargo')::numeric <> 0 or (v_cifras->>'retencion')::numeric <> 0 then
      raise exception 'QBO · las 7 de Cegid: las cifras de la 2026/%/% no dan lo de Cegid. No se cambia nada.', r.serie, r.numero;
    end if;

    -- El asiento, con las piezas de emitir.
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 1, 'fecha', r.dia, 'source_type', 'customer_invoice', 'source_id', v_id, 'concepto', format('Factura 2026/%s/%s · %s', r.serie, r.numero, v_cli->>'nombre'),
        'party_id', r.party_id, 'documento', format('2026/%s/%s', r.serie, r.numero), 'fecha_documento', r.dia, 'confianza', 'seguro',
        'porque', 'Factura hecha en la facturación de Cegid que no había pasado a la contabilidad.'),
      public._conta_venta_apuntes(v_id, format('2026/%s/%s', r.serie, r.numero), r.cuenta, v_cifras, v_quien), null, v_quien, null);
    v_entry := (v_r->>'id')::uuid;
    if v_entry is null then raise exception 'QBO · las 7 de Cegid: la 2026/%/% no ha hecho su asiento. No se cambia nada.', r.serie, r.numero; end if;
    insert into public.conta_respaldo_i2azfe_siete (tabla, fila) values ('añadido:journal_entry', v_entry::text);
    v_val := public._journal_entry_validar(v_entry, v_quien);
    update public.vat_book_entry v set invoice_type = case when r.serie = '2' then 'R4' else 'F1' end, corrects_ref = case when r.serie = '2' then o.number_text end,
           counterpart_name = coalesce(v_cli->>'nombre', v.counterpart_name), updated_at = now()
     where v.entry_id = v_entry;

    -- La huella de la factura, encadenada con la última emitida, y su número: el de Cegid.
    select hash into v_prev from public.customer_invoice where company_id = v_e and status <> 'borrador' and hash is not null order by issued_at desc, id desc limit 1;
    v_hash := encode(sha256(convert_to(concat_ws('|', v_emisor, format('2026/%s/%s', r.serie, r.numero), r.dia::text, c.total::numeric(14,2)::text, coalesce(v_prev, '')), 'UTF8')), 'hex');
    v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
    perform set_config('request.jwt.claims', json_build_object('sub', v_firma, 'role', 'authenticated')::text, true);
    perform set_config('folvy.cuenta_activa', v_firma || ':' || v_acc, true);
    update public.customer_invoice set status = 'emitida', fiscal_year = 2026, number = r.numero, number_text = format('2026/%s/%s', r.serie, r.numero), base = r.base, tax = r.iva, total = r.base + r.iva,
           entry_id = v_entry, prev_hash = v_prev, hash = v_hash, issued_at = clock_timestamp(), issued_by_name = v_quien
     where id = v_id;
    perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);
    perform public._conta_venta_evento(v_id, 'emitida',
      format('Hecha en la facturación de Cegid el %s y metida en Sumied con su número 2026/%s/%s y su asiento nº %s: no había pasado a la contabilidad.', to_char(r.dia, 'DD/MM/YYYY'), r.serie, r.numero, v_val->>'numero'),
      jsonb_build_object('asiento', v_entry, 'numero_asiento', v_val->'numero', 'de', 'cegid'), v_quien);
    if r.serie = '2' then
      perform public._conta_venta_evento(v_orig, 'corregida', format('Corregida con la 2026/2/%s (importes o líneas): Devolución del importe de la factura.', r.numero), jsonb_build_object('rectificativa', v_id), v_quien);
    end if;

    -- Su cobro, el asiento que ya existe. La nota, la que pone el puente X36: así no se apunta dos veces.
    if r.cobro is not null then
      insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by_name, entry_id)
      select v_acc, v_e, v_id, a.fecha, a.importe, r.metodo, 'X36 ' || a.clave, v_quien, r.cobro from public.conta_erp10_cobro_asiento a where a.entry_id = r.cobro and a.company_id = v_e
      returning id into strict v_pago;
      insert into public.conta_respaldo_i2azfe_siete (tabla, fila) values ('añadido:customer_invoice_payment', v_pago::text);
      perform public._conta_venta_evento(v_id, 'cobro', format('Cobrada con el asiento de cobro que ya existía (%s €).', replace((r.base + r.iva)::text, '.', ',')), jsonb_build_object('asiento', r.cobro), v_quien);
    end if;
  end loop;

  insert into public.conta_respaldo_i2azfe_siete (tabla, fila, antes)
  select 'conta_erp10_salida_empresa', company_id::text, jsonb_build_object('series_erp10', series_erp10) from public.conta_erp10_salida_empresa where company_id = v_e;
  update public.conta_erp10_salida_empresa set series_erp10 = jsonb_set(series_erp10, '{emitidas}', '{"3": "1", "4": "1", "5": "1"}'::jsonb) where company_id = v_e;

  -- Lo que tiene que quedar.
  if (select sum(l.debit - l.credit) from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' join public.company_account a on a.id = l.company_account_id
       where l.company_id = v_e and l.entry_id in (select cobro from _i2_siete where cobro is not null union all select fila::uuid from public.conta_respaldo_i2azfe_siete where tabla = 'añadido:journal_entry')
         and a.code in (select cuenta from _i2_siete where n < 7)) <> 0 then
    raise exception 'QBO · las 7 de Cegid · comprobación: las cuentas de los seis cobrados no quedan a cero. No se cambia nada.';
  end if;
  if (select count(*) from public.vat_book_entry v join public.conta_respaldo_i2azfe_siete x on x.tabla = 'añadido:journal_entry' and v.entry_id = x.fila::uuid where v.book = 'issued' and v.voided_at is null) <> 7
     or (select coalesce(sum(tax_amount), 0) from public.vat_book_entry where company_id = v_e and book = 'issued' and voided_at is null and issue_date between '2026-10-01' and '2026-12-31') <> v_iva_antes + 301.20 then
    raise exception 'QBO · las 7 de Cegid · comprobación: el libro de emitidas no sube las 7 líneas y los 301,20 € de IVA. No se cambia nada.';
  end if;
  if (select md5(coalesce(string_agg(l.id::text || l.debit || l.credit || l.company_account_id, '' order by l.id), '')) from public.journal_line l
       where l.company_id = v_e and l.created_at < now()) <> v_apuntes_antes then
    raise exception 'QBO · las 7 de Cegid · comprobación: se ha movido un apunte que no es de estas facturas. No se cambia nada.';
  end if;
  select public._conta_cadena_rota(v_e) into v_n;
  if v_n <> 0 then raise exception 'QBO · las 7 de Cegid · comprobación: la cadena de huellas no cuadra después (%). No se cambia nada.', v_n; end if;
  raise notice 'QBO · las 7 de Cegid: 7 facturas con su asiento y su libro (+301,20 € de IVA), 6 cobros enlazados y la cadena, bien.';
end $$;
