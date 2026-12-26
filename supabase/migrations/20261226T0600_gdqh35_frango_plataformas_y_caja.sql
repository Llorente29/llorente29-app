-- supabase/migrations/20261226T0600_gdqh35_frango_plataformas_y_caja.sql
--
-- FRANGO 2026 · PLATAFORMAS Y CAJA HASTA EL 24/12 (bloque 5). Solo la empresa bd73d3ae-… (1557 en ERP10). Sin nombres de personas (T11).
-- Julio, 26/12 5:40: «si empieza y controla todo para que esté al dia». Fechas, 23/12 16:22: lo que no afecta a impuesto, en su día real; lo que
-- lleva IVA, solo desde el 01/10.
--
-- LO MEDIDO. Las plataformas pagan las ventas MENOS su comisión. En los libros estaba la venta entera en clientes, el cobro neto, y la factura de la
-- comisión como si aún se debiera. El efectivo de enero a septiembre seguía en clientes, y ninguna salida del cajón estaba apuntada.
--
-- QUÉ HACE: 92 asientos nuevos y 26 facturas que pasan a pagadas. No borra ni cambia ningún asiento.
--   1 · Comisiones de enero a septiembre (39 asientos, 177.425,91): cada factura contra los clientes, por plataforma y mes.
--       Fuera, tres de Uber (898,12) que parecen ventas y esperan su PDF, y lo que venía abierto de 2025.
--   2 · Cobros puestos en la cuenta de un proveedor (12 asientos, 7.505,03): Just Eat, Cheerfy y los vales de Edenred con su comisión.
--   3 · Lo que Glovo, Uber y Cheerfy debían el 30/09, a su cuenta de cliente (1 asiento, 13.061,10): lo pagaron en octubre contra ella.
--   4 · Tres facturas de Just Eat de octubre y noviembre que Sumied tenía dentro de su liquidación y nadie había apuntado (713,72 con IVA, y ese IVA
--       es del 4T: 123,87). Una es un abono (−274,26).
--   5 · Comisiones desde el 01/10 (23 asientos): cada factura contra su cliente, y pagada por compensación.
--   6 · Caja (14 asientos): el efectivo de enero a septiembre entra en la 570; lo que salió del cajón y las retiradas de cajero pasan a la 55500002,
--       «Caja, pendiente de justificar», que se abre aquí. La 570 queda, cada fin de mes, con lo que contó Revo en el cajón. No es gasto de nadie:
--       68.583,21 que esperan los justificantes del cliente.
--
-- PARA, sin tocar nada, si algo no es lo medido el 26/12: las cuentas, las facturas, los totales por plataforma o el resultado.
--
-- autorizo: 20261226T0600_gdqh35_frango_plataformas_y_caja.sql (Julio, 26/12 5:40 y 23/12 16:22; 19/12 17:58: los hilos aplican solos).
-- destruye: nada. Asientos nuevos, una subcuenta y 26 facturas que pasan a pagadas, con su respaldo (conta_respaldo_gdqh35_frango). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y al minuto está en ERP10. Uno mal puesto se deshace con otro asiento.

create table if not exists public.conta_respaldo_gdqh35_frango (
  id         bigint generated always as identity primary key,
  paso       text not null check (paso in ('comision_ene_sep', 'cobro_mal_puesto', 'saldo_3009', 'factura_just_eat', 'comision_4t', 'caja')),
  fecha      date not null,
  concepto   text not null,
  importe    numeric(14,2) not null,
  invoice_id uuid,
  antes      jsonb,
  entry_id   uuid not null,
  creado_en  timestamptz not null default now()
);
comment on table public.conta_respaldo_gdqh35_frango is
  'Frango 2026, plataformas y caja (26/12): cada asiento nuevo, su paso, su importe (el total del debe) y la factura que paga, con su estado de antes. Solo la lee el servidor.';
alter table public.conta_respaldo_gdqh35_frango enable row level security;
revoke all on public.conta_respaldo_gdqh35_frango from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e      constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_local  constant uuid := '3289d173-e15c-4047-a6be-f2bf9d951ee8';   -- su único local
  v_quien  constant text := 'Claude (encargo de Julio, 26/12)';
  v_enc    constant text := 'Encargo de Julio del 26/12: plataformas y caja al día. ';
  v_c public.company; r record; f public.supplier_invoice; v_entry uuid; v_n int; v_suma numeric; v_txt text; v_21 uuid; v_r jsonb; v_lineas jsonb; v_neg boolean;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · plataformas y caja: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_gdqh35_frango) then raise exception 'Frango · plataformas y caja: ya está hecho. No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LO MEDIDO --------------------------------------------------------------------------------------------------------------
  create temp table _pc_saldo on commit drop as
    select a.code, sum(l.debit - l.credit)::numeric(14,2) as saldo
      from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.company_id = v_e
      join public.company_account a on a.id = l.company_account_id
     where j.entry_date between date '2026-01-01' and date '2026-12-24' group by a.code;
  select string_agg(code || ' ' || saldo, ' · ' order by code) into v_txt from _pc_saldo
   where code in ('40000071', '40000096', '40000127', '40000143', '41000010', '41000026', '43000000', '43000002', '43000003', '43000004', '43000011', '43000014', '43000099', '57000000');
  if v_txt is distinct from '40000071 -1356.89 · 40000096 -115899.74 · 40000127 -1850.33 · 40000143 -4039.23 · 41000010 -84408.40 · 41000026 -21101.09 · 43000000 225422.40 · 43000002 27877.87 · 43000003 16904.14 · 43000004 2100.96 · 43000011 -126.90 · 43000014 1602.00 · 43000099 11099.62 · 57000000 27850.87' then
    raise exception 'Frango · plataformas y caja: los saldos no son los medidos: %', v_txt;
  end if;
  if exists (select 1 from public.company_account where company_id = v_e and code in ('55500002')) or exists (select 1 from _pc_saldo where code = '43000009') then
    raise exception 'Frango · plataformas y caja: la 55500002 o la 43000009 ya se usan.';
  end if;

  -- La cuenta del efectivo sin justificar.
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, plain_name, kind, source, created_by_name)
  select v_c.account_id, v_e, a.plan, '55500002', '555', 'CAJA, PENDIENTE DE JUSTIFICAR', null, 'own', 'manual', v_quien
    from public.company_account a where a.company_id = v_e and a.code = '55500000';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'Frango · plataformas y caja: no se ha podido abrir la 55500002.'; end if;
  insert into public.company_account_log (account_id, company_id, que, code, detalle, despues, source, done_by_name)
  values (v_c.account_id, v_e, 'subcuenta_creada', '55500002', 'Subcuenta 55500002 · CAJA, PENDIENTE DE JUSTIFICAR, bajo la 555.',
          jsonb_build_object('code', '55500002', 'name', 'CAJA, PENDIENTE DE JUSTIFICAR'), 'manual', v_quien);

  create temp table _pc (orden int generated always as identity, paso text, fecha date, concepto text, porque text, lineas jsonb, factura uuid) on commit drop;

  -- 1 · Las comisiones de enero a septiembre, por plataforma y mes. -------------------------------------------------------------
  create temp table _pc_com on commit drop as
    select a.code as prov, case a.code when '40000096' then 'Glovo' when '41000010' then 'Uber Eats' when '41000026' then 'Just Eat' when '40000143' then 'Too Good To Go' else 'Cheerfy' end as plataforma,
           j.entry_date as dia, (l.credit - l.debit)::numeric(14,2) as importe,
           left(regexp_replace(coalesce(l.concept, j.concept), '-?(GLOVO INFRA|PORTIER|JUST EAT|TOO GOOD|CHEERFY).*$', ''), 40) as numero
      from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
     where j.company_id = v_e and j.status = 'validado' and j.source_type = 'migrated' and j.series = 2 and j.entry_date between date '2026-01-01' and date '2026-09-30'
       and (   (a.code = '40000096' and coalesce(l.concept, j.concept) !~ '^220')                                  -- no los anuncios: se pagan con su recibo
            or (a.code = '41000010' and coalesce(l.concept, j.concept) !~ '-(741996|813008|1188735)-'              -- esperan su PDF: parecen ventas
                                    and l.credit not in (94.82, 9.22))                                             -- eran ventas; ya están anuladas
            or a.code in ('41000026', '40000143')
            or (a.code = '40000127' and l.credit between 0.01 and 64.99));                                         -- la pasarela; la cuota la cobran por el banco
  select string_agg(plataforma || ' ' || n || ' ' || suma, ' · ' order by plataforma) into v_txt from (select plataforma, count(*) n, sum(importe) suma from _pc_com group by 1) x;
  if v_txt is distinct from 'Cheerfy 7 319.28 · Glovo 18 94923.30 · Just Eat 13 12801.21 · Too Good To Go 7 2911.08 · Uber Eats 44 66471.04' then
    raise exception 'Frango · plataformas y caja: las comisiones de enero a septiembre no son las medidas: %', v_txt;
  end if;
  insert into _pc (paso, fecha, concepto, porque, lineas)
  select 'comision_ene_sep', (date_trunc('month', dia) + interval '1 month - 1 day')::date, format('Comisiones de %s de %s, descontadas de sus pagos', plataforma, to_char(dia, 'MM/YYYY')),
         v_enc || 'La plataforma paga las ventas menos su comisión: la factura no se debe, se compensa con lo que debe ella.',
         jsonb_agg(jsonb_build_object('cuenta', prov, 'debe', greatest(importe, 0), 'haber', greatest(-importe, 0), 'comun', true,
                                      'concepto', case when importe > 0 then 'Compensada ' else 'Rectificativa compensada ' end || numero) order by dia, numero)
         || jsonb_build_object('cuenta', '43000000', 'debe', 0, 'haber', sum(importe), 'comun', true, 'concepto', format('Comisiones de %s de %s', plataforma, to_char(dia, 'MM/YYYY')))
    from _pc_com group by plataforma, prov, date_trunc('month', dia), to_char(dia, 'MM/YYYY') having sum(importe) > 0 order by 2, 3;

  -- 2 · Cobros en la cuenta del proveedor. ------------------------------------------------------------------------------------
  create temp table _pc_mal (dia date, prov text, importe numeric(14,2), comision numeric(14,2), cliente text, concepto text) on commit drop;
  insert into _pc_mal values
    ('2026-04-17', '41000026', 2305.85, 0,     '43000000', 'Pago de Just Eat del 17/04, a clientes'),
    ('2026-05-06', '41000026', 1504.63, 0,     '43000000', 'Pago de Just Eat del 06/05, a clientes'),
    ('2026-09-17', '41000026',  767.28, 0,     '43000000', 'Pago de Just Eat del 17/09, a clientes'),
    ('2026-06-30', '40000127',  671.80, 0,     '43000000', 'Pago de Cheerfy del 30/06, a clientes'),
    ('2026-07-07', '40000127',  391.92, 0,     '43000000', 'Pago de Cheerfy del 07/07, a clientes'),
    ('2026-07-14', '40000127',  506.66, 0,     '43000000', 'Pago de Cheerfy del 14/07, a clientes'),
    ('2026-02-03', '40000071',    0.00, 60.24, '43000000', 'Comisión de Edenred descontada de los vales del 03/02'),
    ('2026-08-04', '40000071',    4.01, 41.52, '43000000', 'Vales de Edenred del 04/08, con su comisión'),
    ('2026-09-04', '40000071',  197.50, 35.31, '43000000', 'Vales de Edenred del 04/09, con su comisión'),
    ('2026-10-05', '40000071',  256.91, 43.36, '43000000', 'Vales de Edenred del 05/10, con su comisión'),
    ('2026-11-03', '40000071',  438.31, 70.93, '43000009', 'Vales de Edenred del 03/11, con su comisión'),
    ('2026-12-03', '40000071',  163.91, 44.89, '43000009', 'Vales de Edenred del 03/12, con su comisión');
  select count(*) into v_n from _pc_mal m
   where (m.importe = 0 or (select count(*) from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                             where j.company_id = v_e and j.status = 'validado' and j.entry_date = m.dia and j.series = 3 and a.code = m.prov and l.credit = m.importe) = 1)
     and (m.comision = 0 or (select count(*) from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
                              where j.company_id = v_e and j.status = 'validado' and j.entry_date between m.dia - 5 and m.dia and j.series = 2 and a.code = m.prov and l.credit = m.comision) = 1);
  if v_n <> 12 then raise exception 'Frango · plataformas y caja: solo % de los 12 cobros mal puestos son como se midieron.', v_n; end if;
  insert into _pc (paso, fecha, concepto, porque, lineas)
  select 'cobro_mal_puesto', m.dia, m.concepto, v_enc || 'El cobro estaba en la cuenta del proveedor. Es dinero de un cliente' || case when m.comision > 0 then ', y su comisión ya venía descontada.' else '.' end,
         jsonb_build_array(jsonb_build_object('cuenta', m.prov, 'debe', m.importe + m.comision, 'haber', 0, 'comun', true, 'concepto', m.concepto),
                           jsonb_build_object('cuenta', m.cliente, 'debe', 0, 'haber', m.importe + m.comision, 'comun', true, 'concepto', m.concepto))
    from _pc_mal m order by m.dia;

  -- 3 · Lo que debían el 30/09 y pagaron en octubre contra su cuenta. ---------------------------------------------------------
  --   Glovo: el pago del 19/10 (6.618,05) y su factura 511809 (3.881,92) son de la 2.ª quincena de septiembre.
  --   Uber:  la semana del 28/09 al 04/10 (3.319,53 + 1.746,92) menos las ventas del 1 al 4/10 (2.550,25).
  --   Cheerfy: la semana hasta el 05/10 (403,36) menos las ventas del 1 al 5/10 (358,43).
  if (select sum(l.debit) from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
       where j.company_id = v_e and j.status = 'validado' and j.source_type = 'sales_day_payment' and a.code = '43000003' and j.entry_date between date '2026-10-01' and date '2026-10-04') is distinct from 2550.25
     or (select sum(l.debit) from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
          where j.company_id = v_e and j.status = 'validado' and j.source_type = 'sales_day_payment' and a.code = '43000011' and j.entry_date between date '2026-10-01' and date '2026-10-05') is distinct from 358.43 then
    raise exception 'Frango · plataformas y caja: las ventas de los primeros días de octubre no son las medidas.';
  end if;
  insert into _pc (paso, fecha, concepto, porque, lineas) values ('saldo_3009', '2026-09-30', 'Lo que debían las plataformas el 30/09, a su cuenta',
    v_enc || 'Es lo vendido en septiembre que pagaron en octubre. El cobro ya está en la cuenta de cada una.',
    jsonb_build_array(
      jsonb_build_object('cuenta', '43000002', 'debe', 10499.97, 'haber', 0, 'comun', true, 'concepto', 'Glovo, del 16 al 30/09'),
      jsonb_build_object('cuenta', '43000003', 'debe', 2516.20, 'haber', 0, 'comun', true, 'concepto', 'Uber Eats, del 28 al 30/09'),
      jsonb_build_object('cuenta', '43000011', 'debe', 44.93, 'haber', 0, 'comun', true, 'concepto', 'Cheerfy, del 29 al 30/09'),
      jsonb_build_object('cuenta', '43000000', 'debe', 0, 'haber', 13061.10, 'comun', true, 'concepto', 'Pendiente de Glovo, Uber Eats y Cheerfy el 30/09')));

  -- 4 · Las tres facturas de Just Eat que ya estaban leídas en su liquidación. -------------------------------------------------
  select t.id into v_21 from public.tax_rate t where t.tax_system = 'iva' and t.code like 'iva\_%' and t.rate = 21 and t.valid_to is null and t.is_system limit 1;
  if v_21 is null then raise exception 'Frango · plataformas y caja: no encuentro el IVA del 21 %%.'; end if;
  for r in select x.*, s.id as liq, s.raw from (values ('4133417', date '2026-10-15', -226.66, -47.60, -274.26), ('4157077', date '2026-10-31', 436.70, 91.71, 528.41), ('4178705', date '2026-11-15', 379.81, 79.76, 459.57)) x(numero, dia, base, iva, total)
             left join public.channel_settlement s on s.account_id = v_c.account_id and s.settlement_ref = x.numero and s.source = 'correo_justeat' order by x.dia loop
    if r.liq is null or (r.raw->'factura'->>'base')::numeric <> r.base or (r.raw->'factura'->>'iva')::numeric <> r.iva or (r.raw->'factura'->>'total')::numeric <> r.total
       or (r.raw->>'fecha_factura')::date <> r.dia
       or exists (select 1 from public.supplier_invoice i where i.account_id = v_c.account_id and public._conta_numero_clave(i.invoice_number) = public._conta_numero_clave(r.numero) and i.status <> 'descartada')
       or exists (select 1 from public.journal_entry j left join public.journal_line l on l.entry_id = j.id where j.company_id = v_e and j.status <> 'anulado' and (j.concept like '%' || r.numero || '%' or l.concept like '%' || r.numero || '%')) then
      raise exception 'Frango · plataformas y caja: la factura % de Just Eat no es la medida, o ya está.', r.numero;
    end if;
    v_r := public.conta_comision_del_correo(r.liq, r.raw);
    if v_r->>'estado' is distinct from 'creada' then raise exception 'Frango · plataformas y caja: la factura % no se ha creado: %', r.numero, v_r; end if;
    v_neg := r.total < 0;
    update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now(),
           doc_kind = case when v_neg then 'credit_note' else doc_kind end where id = (v_r->>'factura_id')::uuid and status = 'en_revision';
    select * into f from public.supplier_invoice where id = (v_r->>'factura_id')::uuid;
    if f.company_id is distinct from v_e or f.grand_total is distinct from r.total then raise exception 'Frango · plataformas y caja: la factura % ha salido mal.', r.numero; end if;
    v_lineas := jsonb_build_array(
      jsonb_build_object('cuenta', '62900000', 'debe', greatest(r.base, 0), 'haber', greatest(-r.base, 0), 'local_id', v_local, 'comun', false, 'documento', r.numero),
      jsonb_build_object('cuenta', '47200021', 'debe', greatest(r.iva, 0), 'haber', greatest(-r.iva, 0), 'local_id', v_local, 'comun', false, 'documento', r.numero,
        'iva', jsonb_build_object('tipo_id', v_21, 'base', abs(r.base), 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
      jsonb_build_object('cuenta', '41000026', 'debe', greatest(-r.total, 0), 'haber', greatest(r.total, 0), 'local_id', v_local, 'comun', false, 'documento', r.numero,
        'tercero_id', (select pr.party_id from public.party_role pr where pr.account_id = v_c.account_id and pr.role = 'supplier' and pr.supplier_id = f.supplier_id limit 1)));
    v_r := public._journal_entry_proponer(v_e, jsonb_build_object('series', 2, 'fecha', r.dia, 'concepto', format('%s Just Eat · %s', case when v_neg then 'Abono' else 'Factura' end, r.numero),
        'source_type', 'supplier_invoice', 'source_id', f.id, 'confianza', 'seguro', 'porque', v_enc || 'La factura viene en el correo de la liquidación de Just Eat. No estaba en Cegid ni en Sumied.', 'razones', '[]'::jsonb, 'documento', r.numero),
      v_lineas, null, v_quien, null);
    v_entry := nullif(v_r->>'id', '')::uuid;
    if v_entry is null or coalesce((v_r->>'existente')::boolean, false) then raise exception 'Frango · plataformas y caja: el asiento de la % no ha salido (%).', r.numero, v_r; end if;
    perform public._journal_entry_validar(v_entry, v_quien);
    insert into public.conta_respaldo_gdqh35_frango (paso, fecha, concepto, importe, invoice_id, entry_id) values ('factura_just_eat', r.dia, 'Just Eat ' || r.numero, r.total, f.id, v_entry);
  end loop;

  -- 5 · Las comisiones desde el 01/10, cada una contra su cliente. -----------------------------------------------------------
  create temp table _pc_fac on commit drop as
    select i.id, i.invoice_number, x.prov, j.entry_date as dia, i.grand_total as importe, i.status,
           case when x.prov = '40000096' then '43000002' when x.prov = '41000010' then '43000003' when x.prov = '41000026' then '43000004'
                when x.prov = '40000143' then case when i.invoice_number = '593004' then '43000000' else '43000014' end      -- la de septiembre la pagó en la 43000000
                when x.prov = '40000127' then case when i.invoice_number = 'INV-47795' then '43000000' else '43000011' end end as cliente,
           case x.prov when '40000096' then 'Glovo' when '41000010' then 'Uber Eats' when '41000026' then 'Just Eat' when '40000143' then 'Too Good To Go' when '40000127' then 'Cheerfy' else 'Edenred' end as plataforma,
           to_jsonb(i) as antes
      from public.supplier_invoice i
      join public.journal_entry j on j.company_id = v_e and j.source_type = 'supplier_invoice' and j.source_id = i.id and j.status = 'validado'
      join lateral (select a.code as prov from public.journal_line l join public.company_account a on a.id = l.company_account_id
                     where l.entry_id = j.id and l.credit - l.debit = i.grand_total and a.code in ('40000096', '41000010', '41000026', '40000143', '40000127', '40000071') limit 1) x on true
     where i.company_id = v_e and j.entry_date >= date '2026-10-01'
       and i.invoice_number not in ('INV-47038', 'INV-48440', 'INV-49859', '2201043530');   -- las cuotas de Cheerfy y un anuncio de Glovo: por el banco
  select string_agg(plataforma || ' ' || n || ' ' || suma, ' · ' order by plataforma) into v_txt from (select plataforma, count(*) n, sum(importe) suma from _pc_fac group by 1) x;
  if v_txt is distinct from 'Cheerfy 3 129.61 · Edenred 3 159.18 · Glovo 5 20857.22 · Just Eat 3 713.72 · Too Good To Go 3 1128.15 · Uber Eats 9 12952.22' then
    raise exception 'Frango · plataformas y caja: las facturas desde el 01/10 no son las medidas: %', v_txt;
  end if;
  if exists (select 1 from public.supplier_invoice_payment p join _pc_fac k on k.id = p.invoice_id where p.entry_id is not null) then
    raise exception 'Frango · plataformas y caja: alguna de esas facturas ya está pagada con su asiento.';
  end if;
  insert into _pc (paso, fecha, concepto, porque, lineas, factura)
  select 'comision_4t', k.dia, format('Comisión de %s %s, descontada de sus pagos', k.plataforma, k.invoice_number),
         v_enc || 'La plataforma paga las ventas menos su comisión: la factura no se debe, se compensa con lo que debe ella.',
         jsonb_build_array(jsonb_build_object('cuenta', k.prov, 'debe', greatest(k.importe, 0), 'haber', greatest(-k.importe, 0), 'comun', true, 'concepto', 'Compensada ' || k.invoice_number),
                           jsonb_build_object('cuenta', k.cliente, 'debe', greatest(-k.importe, 0), 'haber', greatest(k.importe, 0), 'comun', true, 'concepto', 'Comisión ' || k.invoice_number)), k.id
    from _pc_fac k where k.cliente is not null order by k.dia, k.invoice_number;

  -- 6 · La caja, mes a mes, como la contó Revo (exportación «Turnos» del 22/12). ------------------------------------------------
  create temp table _pc_caja (fin date, cobrado numeric(14,2), cliente text, salidas numeric(14,2), entradas numeric(14,2), cajero numeric(14,2), cajon numeric(14,2)) on commit drop;
  insert into _pc_caja values   -- «cobrado»: lo que aún no está en la 570; «cajon»: lo que había al abrir el mes siguiente
    ('2026-01-31', 5638.51, '43000000', 5422.00,  60.00,    0.00,  762.01),
    ('2026-02-28', 5226.67, '43000000', 5745.00,  80.00,  250.00,  327.73),
    ('2026-03-31', 4845.92, '43000000', 4615.00,  40.00, 1100.00,  584.91),
    ('2026-04-30', 4939.37, '43000000', 4560.00,  60.00,  600.00, 1023.53),
    ('2026-05-31', 5114.24, '43000000', 6007.00,  50.00, 1100.00,  178.05),
    ('2026-06-30', 4509.19, '43000000', 4150.00,  44.00, 1800.00,  593.00),
    ('2026-07-31', 3496.13, '43000099', 3509.90,  60.00, 2500.00,  518.87),
    ('2026-08-31', 4157.25, '43000099', 4522.00, 180.00, 2100.00,  221.52),
    ('2026-09-30', 3446.24, '43000099', 3431.22,  60.00, 3500.00,  312.80),
    ('2026-10-31', 0,       null,       4562.00,  60.00, 2400.00,  667.35),
    ('2026-11-30', 0,       null,       4233.15,  60.00,  600.00,  640.24),
    ('2026-12-22', 0,       null,       3000.00,  60.00,    0.00,  null);   -- sin contar aún: queda en la 570 lo cobrado del 22 al 24/12 más lo que había el 22/12 al abrir, 219,08
  if (select sum(l.debit - l.credit) from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
       where j.company_id = v_e and j.status = 'validado' and a.code = '57000000' and j.source_type <> 'sales_day_payment' and j.entry_date <= date '2026-12-24') is distinct from (select sum(cajero) from _pc_caja) then
    raise exception 'Frango · plataformas y caja: las retiradas de cajero no son las medidas.';
  end if;
  insert into _pc (paso, fecha, concepto, porque, lineas) values ('caja', '2026-01-01', 'Efectivo que había en el cajón el 01/01', v_enc || 'Revo abrió el año con 523,46 en el cajón y la 570 estaba a cero.',
    jsonb_build_array(jsonb_build_object('cuenta', '57000000', 'debe', 523.46, 'haber', 0, 'comun', true, 'concepto', 'Fondo del cajón al abrir el año'),
                      jsonb_build_object('cuenta', '55500002', 'debe', 0, 'haber', 523.46, 'comun', true, 'concepto', 'Fondo del cajón al abrir el año')));
  insert into _pc (paso, fecha, concepto, porque, lineas)
  select 'caja', k.fin, format('Caja de %s, como la contó Revo', to_char(k.fin, 'MM/YYYY')),
         v_enc || 'El efectivo sale de los turnos de Revo. Lo que salió del cajón y del cajero no tiene justificante: espera en la 55500002, no es gasto.',
         (select jsonb_agg(jsonb_build_object('cuenta', x.cuenta, 'debe', greatest(x.imp, 0), 'haber', greatest(-x.imp, 0), 'comun', true, 'concepto', x.que) order by x.o) from (values
            (1, '57000000', k.cobrado, 'Ventas cobradas en efectivo'), (2, k.cliente, -k.cobrado, 'Ventas cobradas en efectivo'),
            (3, '55500002', k.salidas, 'Salidas del cajón, sin justificante'), (4, '55500002', -k.entradas, 'Entradas de cambio al cajón'),
            (5, '55500002', k.cajero, 'Retiradas de cajero, sin justificante'), (6, '55500002', k.descuadre, 'Descuadres del cajón'),
            (7, '57000000', -(k.salidas - k.entradas + k.cajero + k.descuadre), 'Salidas de efectivo del mes')) x(o, cuenta, imp, que) where x.imp <> 0)
    from (select c.*, (lag(c.cajon, 1, 523.46) over (order by c.fin) + c.efectivo - c.salidas + c.entradas - coalesce(c.cajon, 219.08))::numeric(14,2) as descuadre
            from (select z.*, case when z.cobrado > 0 then z.cobrado when z.fin = date '2026-10-31' then 4823.22 when z.fin = date '2026-11-30' then 4140.37 else 2515.18 end as efectivo from _pc_caja z) c) k
   order by k.fin;
  insert into _pc (paso, fecha, concepto, porque, lineas) values ('caja', '2026-10-01', 'Consumos de empleados de enero a junio, por cobrar', v_enc || 'Revo los apunta como «CXC Empleado»: no son de un cliente. Igual que los de octubre.',
    jsonb_build_array(jsonb_build_object('cuenta', '55500000', 'debe', 103.35, 'haber', 0, 'comun', true, 'concepto', 'Consumos de empleados de enero a junio'),
                      jsonb_build_object('cuenta', '43000000', 'debe', 0, 'haber', 103.35, 'comun', true, 'concepto', 'Consumos de empleados de enero a junio')));

  select string_agg(paso || ' ' || n, ' · ' order by paso) into v_txt from (select paso, count(*) n from _pc group by 1) x;
  if v_txt is distinct from 'caja 14 · cobro_mal_puesto 12 · comision_4t 23 · comision_ene_sep 39 · saldo_3009 1' then raise exception 'Frango · plataformas y caja: los asientos no son los previstos: %', v_txt; end if;

  -- LOS ASIENTOS, por fecha. ---------------------------------------------------------------------------------------------------
  for r in select p.*, (select sum((x->>'debe')::numeric) from jsonb_array_elements(p.lineas) x) as importe from _pc p order by p.fecha, p.orden loop
    v_r := public._journal_entry_proponer(v_e, jsonb_build_object('fecha', r.fecha, 'series', 4, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque, 'razones', '[]'::jsonb),
      r.lineas, '{}'::jsonb, v_quien, null);
    v_entry := nullif(v_r->>'id', '')::uuid;
    if v_entry is null or coalesce((v_r->>'existente')::boolean, false) then raise exception 'Frango · plataformas y caja: «%» no ha salido (%).', r.concepto, v_r; end if;
    perform public._journal_entry_validar(v_entry, v_quien);
    insert into public.conta_respaldo_gdqh35_frango (paso, fecha, concepto, importe, invoice_id, antes, entry_id)
    values (r.paso, r.fecha, r.concepto, r.importe, r.factura, (select k.antes from _pc_fac k where k.id = r.factura), v_entry);
  end loop;

  -- Las 26 facturas, pagadas por compensación, cada una con su asiento (Edenred, con el de sus vales; su comisión de diciembre incluida). ---
  for r in select k.*, coalesce((select b.entry_id from public.conta_respaldo_gdqh35_frango b where b.invoice_id = k.id and b.paso = 'comision_4t'),
                                (select b.entry_id from public.conta_respaldo_gdqh35_frango b join _pc_mal m on m.concepto = b.concepto and m.dia = b.fecha where m.prov = k.prov and m.comision = k.importe)) as asiento from _pc_fac k loop
    if r.asiento is null then raise exception 'Frango · plataformas y caja: la % no tiene su asiento de compensación.', r.invoice_number; end if;
    if exists (select 1 from public.supplier_invoice_payment where invoice_id = r.id) then   -- Sumied ya la compensó al ligarla a su liquidación: le faltaba el asiento
      update public.supplier_invoice_payment set entry_id = r.asiento where invoice_id = r.id and entry_id is null;
    else
      insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by_name)
      select v_c.account_id, v_e, r.id, j.entry_date, r.importe, 'compensation', 'Descontada por la plataforma de lo que paga', r.asiento, v_quien from public.journal_entry j where j.id = r.asiento;
      update public.supplier_invoice i set status = 'pagada', paid_at = j.entry_date, paid_method = 'compensation', payment_method = 'compensation', paid_by_name = v_quien, updated_at = now()
        from public.journal_entry j where i.id = r.id and j.id = r.asiento;
      insert into public.supplier_invoice_payment_log (account_id, invoice_id, action, paid_at, paid_method, actor_name)
      select v_c.account_id, r.id, 'paid', j.entry_date, 'compensation', v_quien from public.journal_entry j where j.id = r.asiento;
    end if;
    update public.supplier_invoice set payment_entry_id = r.asiento where id = r.id and payment_entry_id is null;
  end loop;

  -- LO QUE HA SALIDO -----------------------------------------------------------------------------------------------------------
  select count(*) into v_n from public.conta_respaldo_gdqh35_frango b join public.journal_entry j on j.id = b.entry_id and j.status = 'validado' and j.company_id = v_e and j.entry_date = b.fecha;
  if v_n <> 92 then raise exception 'Frango · plataformas y caja: salen % asientos validados y no 92.', v_n; end if;
  select count(*) into v_n from _pc_fac k join public.supplier_invoice i on i.id = k.id and i.status = 'pagada'
   where (select sum(p.amount) from public.supplier_invoice_payment p where p.invoice_id = i.id and p.entry_id is not null) = i.grand_total;
  if v_n <> 26 then raise exception 'Frango · plataformas y caja: quedan pagadas % facturas y no 26.', v_n; end if;
  select string_agg(code || ' ' || saldo, ' · ' order by code) into v_txt from (
    select a.code, sum(l.debit - l.credit)::numeric(14,2) as saldo from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.company_id = v_e
      join public.company_account a on a.id = l.company_account_id
     where j.entry_date between date '2026-01-01' and date '2026-12-24'
       and a.code in ('40000071', '40000096', '40000127', '40000143', '41000010', '41000026', '43000000', '43000002', '43000003', '43000004', '43000009', '43000011', '43000014', '43000099', '55500002', '57000000') group by a.code) x;
  if v_txt is distinct from '40000071 0.00 · 40000096 -119.22 · 40000127 168.94 · 40000143 0.00 · 41000010 -4985.14 · 41000026 -3722.12 · 43000000 -2643.01 · 43000002 17520.62 · 43000003 6468.12 · 43000004 1387.24 · 43000009 -718.04 · 43000011 -165.97 · 43000014 842.40 · 43000099 0.00 · 55500002 68583.21 · 57000000 641.18' then
    raise exception 'Frango · plataformas y caja: las cuentas no quedan como se midió: %', v_txt;
  end if;
  -- La 570, cada fin de mes, con lo que contó Revo.
  for r in select c.fin, c.cajon, (select sum(l.debit - l.credit) from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.company_id = v_e
             join public.company_account a on a.id = l.company_account_id and a.code = '57000000' where j.entry_date between date '2026-01-01' and c.fin) as libro from _pc_caja c where c.cajon is not null loop
    if r.libro is distinct from r.cajon then raise exception 'Frango · plataformas y caja: la caja del % queda en % y Revo contó %.', r.fin, r.libro, r.cajon; end if;
  end loop;
  -- Nada de esto en un gasto, un ingreso o el IVA antes del 01/10, y ninguna otra cuenta cambia.
  if exists (select 1 from public.conta_respaldo_gdqh35_frango b join public.journal_line l on l.entry_id = b.entry_id join public.company_account a on a.id = l.company_account_id
              where b.paso <> 'factura_just_eat' and a.code ~ '^(6|7|47)') then raise exception 'Frango · plataformas y caja: un asiento sin factura toca un gasto, un ingreso o el IVA.'; end if;
  if exists (select 1 from public.journal_entry where company_id = v_e and status not in ('validado', 'anulado')) then raise exception 'Frango · plataformas y caja: ha quedado algún asiento a medias.'; end if;
  raise notice 'Frango · plataformas y caja: 92 asientos y 26 facturas pagadas.';
end $$;
