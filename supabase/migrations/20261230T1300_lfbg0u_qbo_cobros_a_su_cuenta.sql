-- supabase/migrations/20261230T1300_lfbg0u_qbo_cobros_a_su_cuenta.sql
--
-- QBO · DICIEMBRE, SEGUNDA PARTE: CINCO FACTURAS MÁS DE LO COBRADO (309,03 €), Y CADA COBRO EN SU CUENTA. QBO (58e574ec-…) y, una de las cinco, Anny (dc43e21d-…).
-- Julio, 30/12, 9:50: «de diciembre, las facturas a emitir que esten perfectamente claras, hazlo», y 9:51: «incluye lo que tengas 100% de seguridad del punto 3 y 4».
-- Ni nombres de personas ni N.I.F. aquí (T11): el cliente y su dirección se leen de la base.
--
--   1 · Emite cinco facturas con la fecha de hoy. NO se envía ninguna. Cuatro de QBO: un alta de autónomo (serie 1, 48,00), dos pagos con tarjeta sin destinatario (serie S, 96,80
--       y 24,20) y las comisiones de seguros (serie 4, exenta, 125,03). Una de Anny: una baja de autónomo que se pagó en la cuenta de QBO (serie 1, 15,00).
--   2 · Los cobros ya están en el banco: no apunta otro. El alta estaba en «Clientes varios» y pasa a la 430 de su cliente. Los de tarjeta se quedan en «Clientes varios», que es su
--       cuenta, y se aplican.
--   3 · Las rectificativas 2026/2/42, 43 y 44, emitidas hoy, dejaron tres cobros en la cuenta de quien no era. Pasan a la suya: 15,00 a la cuenta corriente con Anny (55100001,
--       como los otros dos cobros suyos que entraron en QBO), 29,22 al proveedor que los devolvió (40000084) y 125,03 a las comisiones de seguros (43000718).
--   4 · Apunta el recibo de GoCardless del 22/10 de la 2026/1/3136 (212,09), que nunca se apuntó. Con fecha 31/10: la salida de QBO a ERP10 empieza el 26/10.
--
-- NO devuelve dinero a nadie, no envía nada a clientes ni a Hacienda, y no toca una factura ya emitida ni un asiento que ya esté. El banco (57200000) queda igual.
--
-- PARA, sin tocar nada, si algo no es lo medido el 30/12: un cobro que cambia o ya tiene factura, un cliente con una factura nueva en Sumied o en Cegid (la regla de oro, Julio
-- 22/12), un saldo que no es el que era, o si no suma.
--
-- autorizo: 20261230T1300_lfbg0u_qbo_cobros_a_su_cuenta.sql (Julio, 30/12, 9:50 y 9:51).
-- destruye: delete en conta_gc_cobro_factura (tres: ataban un cobro a la factura equivocada) y en conta_banco_decision (las tres decisiones de esos cobros, que se vuelven a poner
--           bien; lo de antes queda en «antes»); update en customer_invoice (solo las dos simplificadas que crea, en borrador), conta_cegid_incidencia (sus tres líneas preparadas se
--           deshacen), conta_cobro_emision (esas tres) y conta_cobro_cliente (el código de un cliente, solo si no lo tiene). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: una factura emitida no se borra; se corrige con su rectificativa.

create table if not exists public.conta_respaldo_lfbg0u_cuentas (
  n          int primary key,
  que        text not null,
  invoice_id uuid,
  numero     text,
  entry_id   uuid,
  cent       bigint not null,
  clave      text not null,
  antes      jsonb,
  at         timestamptz not null default now()
);
comment on table public.conta_respaldo_lfbg0u_cuentas is
  'QBO · las cinco facturas, los tres cobros que pasan a su cuenta y el recibo del 22/10 de la 20261230T1300. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_lfbg0u_cuentas enable row level security;
revoke all on public.conta_respaldo_lfbg0u_cuentas from public, anon, authenticated;

-- Los mismos cerrojos que toman la traída de Cegid, «Facturar el mes» y el proceso de cobros: ninguno trabaja a la vez.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('conta_traer:dc43e21d-2992-4eb3-a378-c867f86d6644', 0));
select pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-10', 0));
select pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_x36_cobros:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));

do $$
declare
  v_q      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_a      constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_julio  constant uuid := 'e298629b-9d34-4d62-9a00-ff7c3fa29a1a';
  v_quien  constant text := 'Claude (encargo de Julio, 30/12, cada cobro a su cuenta)';
  v_que    constant text := 'QBO · cada cobro a su cuenta';
  v_pm     constant text := 'PM01XW3N1ZDBG51WAJM9AEWAC4V1';
  v_3136   constant uuid := '8429c830-d657-4dfa-a91e-e6cfca95fe80';
  v_hoy    constant date := (now() at time zone 'Europe/Madrid')::date;
  v_cuenta uuid; v_antes jsonb; r record; v_n int; v_s numeric; v_mal text; v_g jsonb; v_e jsonb; v_r jsonb; v_x jsonb; v_id uuid; v_num text; v_total numeric;
  v_iva21 uuid; v_exento uuid; v_cod int; v_con text; v_430 text; v_entry uuid; v_varios uuid;
begin
  if not exists (select 1 from public.company where id = v_q) or not exists (select 1 from public.company where id = v_a) then raise notice '%: aquí no están QBO y Anny: nada que hacer.', v_que; return; end if;
  if exists (select 1 from public.conta_respaldo_lfbg0u_cuentas) then raise exception '%: esta tanda ya se ha aplicado. No se toca nada.', v_que using errcode = 'DC101'; end if;
  if v_hoy < date '2026-12-30' or v_hoy > date '2026-12-31' then raise exception '%: hoy es %, y estas facturas son de 2026.', v_que, v_hoy using errcode = 'DC102'; end if;
  select account_id into v_cuenta from public.company where id = v_q;
  v_varios := public._conta_qbo_clientes_varios(v_q);

  -- LAS FACTURAS: quién la emite, serie, cliente, concepto, base e I.V.A. en céntimos, y su cobro (la clave, el ingreso del banco, el día en que se pagó y el asiento donde está).
  create temp table _f on commit drop as select t.*, null::uuid invoice_id, null::text numero, null::int codigo, null::text c430, null::uuid entry_id from (values
    (1, v_q, '1', '91eab49b-b838-4204-831e-1b9980df33c9'::uuid, 'Alta de autónomo', 3967::bigint, 833::bigint, 'mov:d13de5e7-ba39-40bc-8c05-7bb53a8789fc', date '2026-12-17', 'Banco'),
    (2, v_q, 'S', v_varios, 'Otros trámites y gestiones', 8000, 1680, 'mov:e4dcdb2a-73b7-4545-a2ef-b3f439222d72', '2026-12-09', 'Tarjeta'),
    (3, v_q, 'S', v_varios, 'Certificado electrónico', 2000, 420, 'mov:e4dcdb2a-73b7-4545-a2ef-b3f439222d72:l2', '2026-12-09', 'Tarjeta'),
    (4, v_q, '4', '4c2e25d9-8e5a-49d6-b023-628e7da6ff07', 'COMISIONES COMERCIAL DE SEGUROS', 12503, 0, 'mov:9be893bc-6b8f-41a3-b370-ca3c206e78be', '2026-12-11', 'Banco'),
    (5, v_a, '1', '15814932-0359-487f-aa60-4aae8dcb99d7', 'Baja de autónomo', 1240, 260, 'mov:c08eacb5-9b7f-4b73-bde6-cd60c7b79e47', '2026-12-09', 'Banco')
  ) t(n, company_id, serie, party_id, concepto, base, iva, clave, dia, via);
  -- Los tres cobros que pasan a su cuenta: su rectificativa, la factura mal hecha, el cobro, el asiento donde está, de qué cuenta sale y a cuál va (y el cliente de cada una).
  create temp table _t on commit drop as select t.*, null::uuid entry_id from (values
    (11, '34fd1bdc-429b-47bb-8a9c-da534c14388f'::uuid, '2026/2/42', '3b966321-725e-47f6-a31d-46f793e395cc'::uuid, 'mov:c08eacb5-9b7f-4b73-bde6-cd60c7b79e47', 1500::bigint, 370,
      '43000200', '8f0b0a74-d535-4ee0-b853-03fffd4a3f36'::uuid, '55100001', null::uuid, 'Cobro de un cliente de la socia, ingresado en QBO'),
    (12, '1e564f62-2968-4ccd-b856-e4316b6078c4', '2026/2/43', '34246dd7-57e4-46b5-9762-98891395cd2a', 'mov:6319e4d0-ad26-4a6a-940f-2b9a63a312d9', 2922, 372,
      '43000043', '4fb6b15f-5baf-4499-82c4-7c89c2453b98', '40000084', '71d537be-fc52-45d5-ac8a-40d1845d0d66', 'Devolución del proveedor de la luz por una baja'),
    (13, '178dfef4-67a9-4cdc-ad8f-b52ab75cf6af', '2026/2/44', '39176620-cfc5-415c-a71c-2e4c3cd8a9db', 'mov:9be893bc-6b8f-41a3-b370-ca3c206e78be', 12503, 373,
      '43001014', '5132da90-46d9-4605-8695-b701f5cc0cd0', '43000718', '4c2e25d9-8e5a-49d6-b023-628e7da6ff07', 'Cobro de comisiones de seguros')
  ) t(n, recti_id, recti, mala_id, clave, cent, asiento, de, de_party, a, a_party, que);
  -- Las cuentas: lo que tenían el 30/12 (sin importe si no se exige) y lo que se mueven con la tanda.
  create temp table _s on commit drop as select t.*, null::numeric hay from (values
    ('43000504', -169.00, 169.00), ('43000200', -15.00, 15.00), ('43000043', -29.22, 29.22), ('43001014', -125.03, 125.03), ('43000718', 0, 0), ('43000167', 0.20, -212.09),
    ('43000312', 0, 0), ('40000084', null, -29.22), ('55100001', null, -15.00), ('57200002', null, 212.09), ('57200000', null, 0)
  ) t(code, medido, mueve);

  -- LA GUARDA: lo medido el 30/12 ------------------------------------------------------------------------------------------
  if (select sum(base + iva) from _f) <> 30903 or (select sum(cent) from _t) <> 16925 then raise exception '%: las listas no suman.', v_que using errcode = 'DC103'; end if;
  select string_agg(n::text, ', ') into v_mal from _f where iva <> case when serie = '4' then 0 else round(base * 0.21) end;
  if v_mal is not null then raise exception '%: líneas que no llevan su I.V.A.: %.', v_que, v_mal using errcode = 'DC104'; end if;
  update _s set hay = coalesce((select sum(x.debit - x.credit) from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
     where j.company_id = v_q and j.status in ('validado', 'anulado') and a.company_id = v_q and a.code = _s.code), 0)
   where true;
  select string_agg(code || ': ' || hay, ', ') into v_mal from _s where hay <> medido or not exists (select 1 from public.company_account a where a.company_id = v_q and a.code = _s.code);
  if v_mal is not null then raise exception '%: cuentas que no tienen el saldo medido: %.', v_que, v_mal using errcode = 'DC105'; end if;
  -- Los cinco ingresos del banco, conciliados con su asiento, y cada asiento en la cuenta de cliente que se midió.
  perform 1 from public.bank_movement b where 'mov:' || b.id in (select clave from _f union select clave from _t) order by b.id for update;
  select count(*) into v_n from (values
    ('d13de5e7-ba39-40bc-8c05-7bb53a8789fc'::uuid, 48.00, date '2026-12-17', 3, 312, '43000504'), ('e4dcdb2a-73b7-4545-a2ef-b3f439222d72', 121.00, '2026-12-10', 3, 308, '43000504'),
    ('c08eacb5-9b7f-4b73-bde6-cd60c7b79e47', 15.00, '2026-12-09', 4, 370, '43000200'), ('6319e4d0-ad26-4a6a-940f-2b9a63a312d9', 29.22, '2026-12-11', 4, 372, '43000043'),
    ('9be893bc-6b8f-41a3-b370-ca3c206e78be', 125.03, '2026-12-11', 4, 373, '43001014')) m(mov, importe, dia, serie, asiento, cta)
    join public.bank_movement b on b.id = m.mov and b.company_id = v_q and b.op_date = m.dia and b.amount = m.importe and b.status = 'casado'
    join public.bank_match k on k.movement_id = b.id and k.status = 'vivo' join public.journal_entry j on j.id = k.journal_entry_id and j.series = m.serie and j.number = m.asiento and j.status = 'validado'
   where (select sum(x.credit - x.debit) from public.journal_line x join public.company_account a on a.id = x.company_account_id where x.entry_id = j.id and a.code = m.cta) = m.importe;
  if v_n <> 5 then raise exception '%: de los 5 ingresos del banco están como se midieron %.', v_que, v_n using errcode = 'DC106'; end if;
  -- Dos no tienen factura ni nada decidido, y los otros tres están atados solo a la factura mal hecha, con la decisión de facturarla.
  if exists (select 1 from public.conta_gc_cobro_factura x where x.gc_id ~ '^mov:(d13de5e7-ba39-40bc-8c05-7bb53a8789fc|e4dcdb2a-73b7-4545-a2ef-b3f439222d72)')
     or exists (select 1 from public.conta_qbo_simplificada_emitida x where x.clave ~ '^mov:(d13de5e7-ba39-40bc-8c05-7bb53a8789fc|e4dcdb2a-73b7-4545-a2ef-b3f439222d72)' or x.clave ~ '^tpv:2026-12-(09|10)')
     or exists (select 1 from public.conta_banco_decision x where x.company_id = v_q and x.clave ~ '^mov:(d13de5e7-ba39-40bc-8c05-7bb53a8789fc|e4dcdb2a-73b7-4545-a2ef-b3f439222d72)')
     or exists (select 1 from public.customer_invoice_payment p join public.bank_match k on k.journal_entry_id = p.entry_id and k.status = 'vivo'
                 where k.movement_id in ('d13de5e7-ba39-40bc-8c05-7bb53a8789fc', 'e4dcdb2a-73b7-4545-a2ef-b3f439222d72')) then
    raise exception '%: un ingreso sin factura ya la tiene, o ya tiene algo decidido.', v_que using errcode = 'DC107'; end if;
  select count(*) into v_n from _t t join public.conta_gc_cobro_factura x on x.company_id = v_q and x.gc_id = t.clave and x.invoice_id = t.mala_id
    join public.conta_banco_decision d on d.company_id = v_q and d.clave = t.clave and d.decision = 'facturar' and d.antes is null
   where (select count(*) from public.conta_gc_cobro_factura y where y.gc_id = t.clave or y.gc_id like t.clave || ':%') = 1
     and exists (select 1 from public.customer_invoice_payment p join public.journal_entry j on j.id = p.entry_id and j.company_id = v_q and j.series = 4 and j.number = t.asiento
                  where p.invoice_id = t.mala_id and round(p.amount * 100) = t.cent);
  if v_n <> 3 then raise exception '%: de los 3 cobros mal puestos están como se midieron %.', v_que, v_n using errcode = 'DC108'; end if;
  -- Sus rectificativas: emitidas, por ese importe, de esa factura, y sin ningún cobro.
  select count(*) into v_n from _t t join public.customer_invoice i on i.id = t.recti_id and i.company_id = v_q and i.number_text = t.recti and i.status = 'emitida' and i.corrects_id = t.mala_id
     and round(i.total * 100) = -t.cent and i.party_id = t.de_party and not exists (select 1 from public.customer_invoice_payment p where p.invoice_id = i.id);
  if v_n <> 3 then raise exception '%: de las 3 rectificativas están como se midieron %.', v_que, v_n using errcode = 'DC109'; end if;
  -- El recibo del 22/10: cobrado, sin factura y sin asiento; y la suya, sin cobrar.
  if not exists (select 1 from public.conta_gc_cobro g where g.company_id = v_q and g.gc_id = v_pm and g.fecha = date '2026-10-22' and g.importe = 212.09 and g.estado = 'paid_out' and g.devuelto_el is null)
     or exists (select 1 from public.conta_gc_cobro_factura x where x.gc_id like v_pm || '%' or x.invoice_id = v_3136) or exists (select 1 from public.conta_gc_asiento a where a.gc_id = v_pm)
     or not exists (select 1 from public.customer_invoice i where i.id = v_3136 and i.company_id = v_q and i.number_text = '2026/1/3136' and i.status = 'emitida' and i.total = 212.09
                      and not exists (select 1 from public.customer_invoice_payment p where p.invoice_id = i.id)) then
    raise exception '%: el recibo del 22/10 o su factura no están como se midieron.', v_que using errcode = 'DC110'; end if;
  -- LA REGLA DE ORO: ninguna factura nueva de estos clientes, ni en Sumied ni en Cegid.
  select string_agg(coalesce(i.number_text, 'borrador'), ', ') into v_mal from public.customer_invoice i join (select distinct company_id, party_id from _f where serie <> 'S') f using (company_id, party_id)
   where i.doc_type = 'factura' and (i.status = 'borrador' or i.created_at >= timestamptz '2026-12-30 08:50+00');
  if v_mal is not null then raise exception '%: hay facturas nuevas de estos clientes: %.', v_que, v_mal using errcode = 'DC111'; end if;
  select string_agg(i.number_text, ', ') into v_mal from public.customer_invoice i join _f f on f.company_id = i.company_id and f.party_id = i.party_id and f.serie <> 'S'
   where i.status = 'emitida' and i.issue_date >= date '2026-10-01' and round(i.total * 100) = f.base + f.iva;
  if v_mal is not null then raise exception '%: puede que ya estén facturadas: %.', v_que, v_mal using errcode = 'DC112'; end if;
  select string_agg(distinct x.serie || '/' || x.codigo, ', ') into v_mal from public.conta_cegid_factura x join _f f on f.serie <> 'S' join public.party p on p.id = f.party_id
   where x.company_id in (v_q, v_a) and x.fecha_cegid >= 20261201 and upper(regexp_replace(x.nif, '[^A-Za-z0-9]', '', 'g')) = upper(regexp_replace(p.tax_id, '[^A-Za-z0-9]', '', 'g'));
  if v_mal is not null then raise exception '%: Cegid tiene facturas de diciembre de estos clientes: %.', v_que, v_mal using errcode = 'DC113'; end if;
  if exists (select 1 from public.conta_cegid_factura x where x.company_id = v_q and x.ejercicio::text = '2026' and ((x.serie = '4' and x.codigo > 12) or (x.serie = 'S' and x.codigo > 6))) then
    raise exception '%: en Cegid hay ya un número posterior de la serie 4 o de la S.', v_que using errcode = 'DC114'; end if;
  if (select string_agg(c.series_code || ' ' || c.last_number, ', ' order by c.series_code) from public.customer_invoice_counter c where c.company_id = v_q and c.fiscal_year = 2026 and c.series_code in ('4', 'S'))
     is distinct from '4 12, S 6' then raise exception '%: las series 4 y S no están como se midieron.', v_que using errcode = 'DC115'; end if;

  -- 0 · EL CLIENTE DEL ALTA: su dirección, la que tiene en Cegid; y el código de las comisiones de seguros, el de su 430 -------------
  insert into public.customer_fiscal (party_id, account_id, legal_name, entity_kind, fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, email)
  select p.id, v_cuenta, c.nombre_fiscal, 'self_employed', c.direccion, c.codigo_postal, c.poblacion, c.provincia, c.email
    from _f f join public.party p on p.id = f.party_id and p.account_id = v_cuenta join public.conta_cegid_cliente c on c.company_id = v_a and c.nif = p.tax_id
   where f.n = 1 and coalesce(btrim(c.direccion), '') <> '' and coalesce(btrim(c.codigo_postal), '') <> '' and coalesce(btrim(c.poblacion), '') <> '';
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception '%: la dirección del cliente del alta no está en Cegid como se midió.', v_que using errcode = 'DC116'; end if;
  if exists (select 1 from public.conta_cobro_cliente k where k.company_id = v_q and k.codigo_cliente = 718) then raise exception '%: el código 718 ya es de otro.', v_que using errcode = 'DC117'; end if;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, updated_by_name)
  select v_q, party_id, v_cuenta, 718, v_quien from _f where n = 4
  on conflict (company_id, party_id) do update set codigo_cliente = excluded.codigo_cliente where public.conta_cobro_cliente.codigo_cliente is null;

  -- 1 · LAS TRES DECISIONES EQUIVOCADAS, FUERA ------------------------------------------------------------------------------
  v_antes := public._conta_cobro_como(v_julio, v_cuenta);
  insert into public.conta_respaldo_lfbg0u_cuentas (n, que, invoice_id, numero, cent, clave, antes)
  select t.n, t.que, t.recti_id, t.recti, t.cent, t.clave, jsonb_build_object('atado', to_jsonb(x), 'decision', to_jsonb(d),
         'lineas', (select jsonb_agg(i.id) from public.conta_cegid_incidencia i where i.company_id = v_q and i.origen_clave = t.clave and i.estado = 'mandada'))
    from _t t join public.conta_gc_cobro_factura x on x.company_id = v_q and x.gc_id = t.clave join public.conta_banco_decision d on d.company_id = v_q and d.clave = t.clave;
  delete from public.conta_gc_cobro_factura x using _t t where x.company_id = v_q and x.gc_id = t.clave and x.invoice_id = t.mala_id;
  for r in select * from _t order by n loop perform public.conta_banco_decision_deshacer(v_q, r.clave); end loop;
  if exists (select 1 from public.conta_cegid_incidencia i join _t t on t.clave = i.origen_clave where i.company_id = v_q and i.estado in ('mandando', 'mandada', 'facturada'))
     or exists (select 1 from public.conta_banco_decision d join _t t on t.clave = d.clave where d.company_id = v_q) then
    raise exception '%: una decisión equivocada no se ha podido deshacer.', v_que using errcode = 'DC118'; end if;

  -- 2 · LAS CINCO FACTURAS --------------------------------------------------------------------------------------------------
  select id into strict v_iva21 from public.tax_rate where is_system and code = 'iva_general' and rate = 21;
  select id into strict v_exento from public.tax_rate where is_system and code = 'exento' and tax_system = 'iva' and territory = 'peninsula_baleares';
  for r in select * from _f order by n loop
    if r.serie = 'S' then
      select a.code into v_430 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
       where k.company_id = v_q and k.entity = 'customer' and k.entity_id = r.party_id::text and k.role = 'principal';
      if v_430 is distinct from '43000504' then raise exception '%: «Clientes varios» no es la 43000504.', v_que using errcode = 'DC119'; end if;
      v_cod := null;
    else
      v_430 := public._conta_cobro_cuenta_cliente(r.company_id, r.party_id, v_quien);
      select codigo_cliente into v_cod from public.conta_cobro_cliente where company_id = r.company_id and party_id = r.party_id;
      if v_430 is distinct from '430' || lpad(v_cod::text, 5, '0') or (r.n = 4 and v_430 <> '43000718') or (r.n = 5 and v_430 <> '43000899') then
        raise exception '%: el código % no es el de la %.', v_que, v_cod, v_430 using errcode = 'DC120'; end if;
      -- El código nuevo del alta no puede ser el de otro cliente en el Cegid de QBO.
      if r.n = 1 and exists (select 1 from public.conta_cegid_cliente c where c.company_id = v_q and c.codigo = v_cod) then raise exception '%: el código % ya es de otro en Cegid.', v_que, v_cod using errcode = 'DC121'; end if;
    end if;
    v_g := public.conta_venta_guardar(r.company_id, null, jsonb_strip_nulls(jsonb_build_object('cliente_id', r.party_id, 'fecha', v_hoy, 'serie', r.serie, 'fecha_operacion', case when r.serie = 'S' then r.dia end,
        -- La mediación de seguros está exenta por el artículo 20 de la Ley del I.V.A. (E1).
        'tipo_venta', case when r.serie = '4' then jsonb_build_object('exenta', 'E1') end)),
      jsonb_build_array(jsonb_build_object('concepto', r.concepto, 'cantidad', 1, 'precio', r.base / 100.0, 'descuento', 0, 'tipo_id', case when r.serie = '4' then v_exento else v_iva21 end,
        'cuenta_id', public._conta_cobro_cuenta(r.company_id, case when r.serie = '4' then '70500002' else '70500000' end, 'Prestaciones de servicios', v_quien))), v_quien);
    v_id := (v_g ->> 'id')::uuid;
    if r.serie = 'S' then update public.customer_invoice set customer = '{}'::jsonb where id = v_id and status = 'borrador'; end if;
    v_total := public._conta_cobro_cuota_exacta(v_id, jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('ivaCent', r.iva))), (v_g ->> 'total')::numeric);
    if round(v_total * 100) <> r.base + r.iva then raise exception '%: la factura % saldría por % y no por %.', v_que, r.n, v_total, (r.base + r.iva) / 100.0 using errcode = 'DC122'; end if;
    if coalesce((public.verifactu_comprobar(v_id) ->> 'va')::boolean, false) then raise exception '%: la empresa envía sus facturas a Verifactu. No se emite nada.', v_que using errcode = 'DC123'; end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    if round((v_e ->> 'total')::numeric * 100) <> r.base + r.iva then raise exception '%: la factura % ha salido por %.', v_que, r.n, v_e ->> 'total' using errcode = 'DC124'; end if;
    select number_text into v_num from public.customer_invoice where id = v_id;
    -- Las simplificadas no llevan esta fila (como la 2026/S/5 y la 2026/S/6): así su PDF lo hace el servidor.
    if r.serie <> 'S' then
      insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
      values (r.company_id, v_cuenta, '2026-12', r.serie, v_cod, v_id, false, v_quien, jsonb_build_object('codigo', v_cod, 'suplidos', '[]'::jsonb, 'mes_servicio', null,
        'filas', jsonb_build_array(jsonb_build_object('mes', null, 'tipo', 'linea', 'nombre', r.concepto, 'cantidad', 1, 'precioCent', r.base, 'explicacion', null, 'importeCent', r.base)),
        'pago', jsonb_build_object('detalle', null, 'forma', 'Transferencia bancaria'), 'pagado', jsonb_build_object('cent', r.base + r.iva, 'fecha', r.dia)));
    end if;
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (r.company_id, v_cuenta, r.clave, v_id);
    update _f set invoice_id = v_id, numero = v_num, codigo = v_cod, c430 = v_430 where n = r.n;
  end loop;

  -- 3 · CADA COBRO, A SU CUENTA: un traspaso, que no toca el banco ------------------------------------------------------------
  for r in select 1 n, f.numero que, '43000504'::text de, v_varios de_party, f.c430 a, f.party_id a_party, f.dia, f.base + f.iva cent, 'Cobro de la factura ' || f.numero || ' (transferencia del 17/12), que estaba en clientes varios' con from _f f where f.n = 1
           union all select t.n, t.recti, t.de, t.de_party, t.a, t.a_party, v_hoy, t.cent, t.que || ' (banco del ' || to_char(b.op_date, 'DD/MM') || '); estaba en otro cliente, rectificativa ' || t.recti
             from _t t join public.bank_movement b on 'mov:' || b.id = t.clave order by 1 loop
    v_r := public._journal_entry_proponer(v_q,
      jsonb_build_object('fecha', r.dia, 'series', 3, 'concepto', r.con, 'source_type', 'manual', 'confianza', 'seguro', 'razones', '[]'::jsonb, 'party_id', coalesce(r.a_party, r.de_party),
        'porque', 'El cobro se apuntó en la cuenta de quien no era.'),
      jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('cuenta', r.de, 'debe', r.cent / 100.0, 'haber', 0, 'concepto', r.con, 'comun', true, 'tercero_id', r.de_party)),
                        jsonb_strip_nulls(jsonb_build_object('cuenta', r.a, 'debe', 0, 'haber', r.cent / 100.0, 'concepto', r.con, 'comun', true, 'tercero_id', r.a_party))),
      '{}'::jsonb, v_quien, null);
    v_entry := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_entry, v_quien);
    update _f set entry_id = v_entry where n = r.n;
    update _t set entry_id = v_entry where n = r.n;
    update public.conta_respaldo_lfbg0u_cuentas set entry_id = v_entry where n = r.n;
  end loop;
  -- El de tarjeta ya está en su cuenta: se aplica su asiento. El de las comisiones, su traspaso. El de Anny no se apunta en sus libros aquí (como la 2026/1/697).
  update _f set entry_id = (select k.journal_entry_id from public.bank_match k where k.movement_id = 'e4dcdb2a-73b7-4545-a2ef-b3f439222d72' and k.status = 'vivo') where serie = 'S';
  update _f set entry_id = (select entry_id from _t where n = 13) where n = 4;
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by, created_by_name, entry_id)
  select v_cuenta, v_q, invoice_id, dia, (base + iva) / 100.0, via, 'cobro:' || clave, v_julio, v_quien, entry_id from _f where company_id = v_q;
  -- La rectificativa queda saldada: lo que se cobró de más ya no está en la cuenta de ese cliente. A nadie se le devuelve dinero.
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by, created_by_name, entry_id)
  select v_cuenta, v_q, recti_id, v_hoy, -cent / 100.0, 'Banco', 'El cobro no era de este cliente: pasa a su cuenta', v_julio, v_quien, entry_id from _t;
  -- Qué paga cada ingreso, para «Facturar el mes».
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, nota, quien, antes)
  select v_q, v_cuenta, f.clave, 'paga_factura', f.codigo, f.serie || '/' || split_part(f.numero, '/', 3), null::text, v_quien, jsonb_build_object('tanda', '20261230T1300_lfbg0u') from _f f where f.n in (1, 4)
  union all select v_q, v_cuenta, f.clave, 'no_es_cobro', null, null, format('Es de un cliente de Anny que pagó en la cuenta de QBO: su factura es la %s de Anny.', f.numero), v_quien, jsonb_build_object('tanda', '20261230T1300_lfbg0u') from _f f where f.n = 5
  union all select v_q, v_cuenta, t.clave, 'no_es_cobro', null, null, 'Devolución de un proveedor (la luz, por una baja): no es el cobro de un cliente.', v_quien, jsonb_build_object('tanda', '20261230T1300_lfbg0u') from _t t where t.n = 12;

  -- 4 · EL RECIBO DEL 22/10, con el mismo camino que los demás y fecha 31/10 -----------------------------------------------------
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_q, v_cuenta, v_pm, v_3136);
  select to_jsonb(x) into v_x from public._conta_gc_asientos_plan(v_q, date '2026-10-01') x where x.clase = 'cobro' and x.gc_id = v_pm;
  if v_x is null or v_x ->> 'cuenta' is distinct from '43000167' or (v_x ->> 'importe')::numeric is distinct from 212.09 or jsonb_array_length(v_x -> 'pendiente') <> 0 then
    raise exception '%: el recibo del 22/10 no se puede apuntar: %.', v_que, v_x using errcode = 'DC125'; end if;
  perform public._conta_gc_asiento_soltar(v_q, v_x || jsonb_build_object('fecha', '2026-10-31', 'concepto', (v_x ->> 'concepto') || ' (cobrado el 22/10)'), v_quien);
  select a.entry_id into v_entry from public.conta_gc_asiento a where a.company_id = v_q and a.clase = 'cobro' and a.gc_id = v_pm;
  insert into public.conta_respaldo_lfbg0u_cuentas (n, que, invoice_id, numero, entry_id, cent, clave) values (21, 'Recibo del 22/10, apuntado', v_3136, '2026/1/3136', v_entry, 21209, v_pm);
  insert into public.conta_respaldo_lfbg0u_cuentas (n, que, invoice_id, numero, entry_id, cent, clave) select n, concepto, invoice_id, numero, entry_id, base + iva, clave from _f;

  -- LO QUE HA SALIDO -------------------------------------------------------------------------------------------------------
  select count(*), sum(i.total) into v_n, v_s from _f f join public.customer_invoice i on i.id = f.invoice_id and i.company_id = f.company_id
   where i.status = 'emitida' and i.issue_date = v_hoy and i.sent_at is null and round(i.total * 100) = f.base + f.iva and round(i.tax * 100) = f.iva and i.withholding_amount = 0
     and exists (select 1 from public.journal_entry j where j.id = i.entry_id and j.status = 'validado') and (f.serie <> 'S' or i.operation_date = f.dia);
  if v_n <> 5 or v_s <> 309.03 or (select string_agg(numero, ', ' order by n) from _f where n in (2, 3, 4)) <> '2026/S/7, 2026/S/8, 2026/4/13' then
    raise exception '%: han salido bien % facturas por %.', v_que, v_n, v_s using errcode = 'DC126'; end if;
  select string_agg(t.code || ': ' || t.hay || ' y ' || t.ahora, ', ') into v_mal from (
    select s.*, coalesce((select sum(x.debit - x.credit) from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
       where j.company_id = v_q and j.status in ('validado', 'anulado') and a.company_id = v_q and a.code = s.code), 0) ahora
      from (select code, hay, mueve from _s union all select c430, 0, 0 from _f where n = 1) s) t where t.ahora <> t.hay + t.mueve;
  if v_mal is not null then raise exception '%: cuentas que no quedan como deben (antes y ahora): %.', v_que, v_mal using errcode = 'DC127'; end if;
  -- Cobradas enteras las cuatro de QBO y la 3136, y saldadas las tres rectificativas.
  select string_agg(i.number_text, ', ') into v_mal from public.customer_invoice i where (i.id in (select invoice_id from _f where company_id = v_q) or i.id in (select recti_id from _t) or i.id = v_3136)
     and i.total <> (select coalesce(sum(p.amount), 0) from public.customer_invoice_payment p where p.invoice_id = i.id);
  if v_mal is not null then raise exception '%: sin saldar: %.', v_que, v_mal using errcode = 'DC128'; end if;
  if not exists (select 1 from public.journal_entry j where j.id = v_entry and j.status = 'validado' and j.entry_date = date '2026-10-31') then raise exception '%: el recibo del 22/10 no queda el 31/10.', v_que using errcode = 'DC129'; end if;
  if exists (select 1 from public.journal_entry j join public.journal_line x on x.entry_id = j.id join public.company_account a on a.id = x.company_account_id
              where j.company_id = v_q and j.validated_by_name = v_quien and a.code = '57200000') then raise exception '%: se ha apuntado otro cobro en el banco.', v_que using errcode = 'DC130'; end if;
  if exists (select 1 from public._conta_cobros_que_esperan(v_q, date '2026-10-01') w where w.clave = 'cobro:' || v_pm) then raise exception '%: el recibo del 22/10 vuelve a salir como pendiente.', v_que using errcode = 'DC131'; end if;
  select string_agg(x.clave || ' ' || x.cent, ', ') into v_mal from public._conta_cobrado_sin_factura(v_q, date '2026-10-15') x
   where x.cent > 0 and (x.clave = v_pm or x.clave ~ '(d13de5e7-ba39|e4dcdb2a-73b7|c08eacb5-9b7f|6319e4d0-ad26|9be893bc-6b8f)');
  if v_mal is not null then raise exception '%: siguen sin factura: %.', v_que, v_mal using errcode = 'DC132'; end if;
  if not coalesce((public.conta_qbo_relacion_del_mes(v_q, date '2026-12-01') ->> 'cuadra')::boolean, false) then raise exception '%: los cobros y las facturas de diciembre de QBO dejan de cuadrar.', v_que using errcode = 'DC133'; end if;
  perform public._conta_cobro_dejar(v_antes);
  raise notice '%: %; tres cobros en su cuenta y el recibo del 22/10 apuntado.', v_que, (select string_agg(numero, ', ' order by n) from _f);
end $$;

set constraints all immediate;
