-- supabase/migrations/20261230T1500_lfbg0u_qbo_sociedades_y_suplidos.sql
--
-- QBO · DICIEMBRE, CUARTA PARTE: LA FACTURA QUE SUSTITUYE A LA 2026/1/3130 (667,00 €), A SU CLIENTE. Solo QBO (58e574ec-…).
-- Julio, 30/12, 9:50: «de diciembre, las facturas a emitir que esten perfectamente claras, hazlo», y 9:51: «incluye lo que tengas 100% de seguridad del punto 3 y 4».
-- Ni nombres de clientes ni N.I.F. aquí (T11): se leen de la base.
--
-- La 2026/1/3130 se hizo a otro cliente y Julio la ha anulado hoy con su rectificativa. El ingreso del 14/12 (667,00) es de este otro, y paga lo que se le reclamó por correo el 12/12:
--   · 420,50 que faltaban del paquete de Sociedades, cuentas y libros (662,50). El paquete son 447,08 + I.V.A. + 121,53 de tasas del Registro, como en la 2026/1/2473. Los 242,00 que
--     ya pagó en junio son 200,00 + I.V.A. (siguen en anticipos, de un trimestre presentado: aquí no se tocan). Faltan 247,08 + 51,89 = 298,97, y los 121,53 de suplidos: 52,72 de
--     legalizar los libros (07/06) y 68,81 de depositar las cuentas (22/06), con las dos facturas del Registro a su nombre.
--   · 246,50 a cuenta de la gestoría de junio a agosto: 203,72 + 42,78.
--
--   1 · Emite esa factura con la fecha de hoy, SIN enviarla.
--       Los suplidos van a la 555 de ese cliente, que se abre nueva. Queda en −121,53 hasta que se lleve a ella el pago al Registro (aparte: no se ha localizado su apunte).
--   2 · Pasa el cobro de la 430 del otro cliente a la suya (un traspaso: el banco no se toca) y deja saldada la rectificativa.
--
-- NO devuelve dinero a nadie, no envía nada a clientes ni a Hacienda, y no toca una factura ya emitida ni un asiento que ya esté.
-- PARA, sin tocar nada, si algo no es lo medido el 30/12: la rectificativa no está emitida, el cobro cambia, el cliente tiene una factura nueva en Sumied o en Cegid (la regla de
-- oro, Julio 22/12), algo de esto ya está facturado, un saldo no es el que era, o no suma.
--
-- autorizo: 20261230T1500_lfbg0u_qbo_sociedades_y_suplidos.sql (Julio, 30/12, 9:50 y 9:51).
-- destruye: delete en conta_gc_cobro_factura (una: ataba el cobro a la factura equivocada) y en conta_banco_decision (la de ese cobro, que se vuelve a poner bien; lo de antes queda en
--           «antes»); conta_cegid_incidencia y conta_cobro_emision (su línea preparada se deshace). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: una factura emitida no se borra; se corrige con su rectificativa.

create table if not exists public.conta_respaldo_lfbg0u_sociedades (
  n          int primary key,
  que        text not null,
  invoice_id uuid not null,
  numero     text not null,
  entry_id   uuid not null,
  cent       bigint not null,
  clave      text not null,
  antes      jsonb,
  at         timestamptz not null default now()
);
comment on table public.conta_respaldo_lfbg0u_sociedades is
  'QBO · la factura que sustituye a la 2026/1/3130 y su cobro, de la 20261230T1500. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_lfbg0u_sociedades enable row level security;
revoke all on public.conta_respaldo_lfbg0u_sociedades from public, anon, authenticated;

-- Los mismos cerrojos que toman la traída de Cegid, «Facturar el mes» y el proceso de cobros: ninguno trabaja a la vez.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_x36_cobros:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));

do $$
declare
  v_q      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_julio  constant uuid := 'e298629b-9d34-4d62-9a00-ff7c3fa29a1a';
  v_quien  constant text := 'Claude (encargo de Julio, 30/12, la que sustituye a la 3130)';
  v_que    constant text := 'QBO · la que sustituye a la 3130';
  v_party  constant uuid := '3049734c-8384-4fb9-9bb0-acfef5681550';
  v_otro   constant uuid := '1cd345d7-a72f-4c04-b812-02be449dd131';
  v_mov    constant uuid := '5edd3a16-edbe-402f-848e-f39eb240db27';
  v_clave  constant text := 'mov:5edd3a16-edbe-402f-848e-f39eb240db27';
  v_mala   constant uuid := 'c52fa6fb-323d-4a0d-ac7f-e2ff65fc281a';
  v_recti  constant uuid := '634e37ab-486c-49b6-99b2-11827e166ae4';
  v_c1     constant text := 'Impuesto de Sociedades, cuentas anuales y libros de 2025 · lo que faltaba';
  v_c2     constant text := 'Gestoría de junio a agosto de 2026 · a cuenta';
  v_sup    constant jsonb := '[{"frase": "Registro Mercantil · legalización de libros", "cent": 5272}, {"frase": "Registro Mercantil · depósito de cuentas", "cent": 6881}]';
  v_hoy    constant date := (now() at time zone 'Europe/Madrid')::date;
  v_cuenta uuid; v_antes jsonb; v_era jsonb; v_cobro uuid; v_entry uuid; v_iva21 uuid; v_705 uuid; v_555 uuid; v_g jsonb; v_e jsonb; v_r jsonb; v_id uuid; v_num text; v_rnum text; v_con text; v_mal text;
  v_total numeric; v_s numeric; v_n int;
begin
  if not exists (select 1 from public.company where id = v_q) then raise notice '%: aquí no está QBO: nada que hacer.', v_que; return; end if;
  if exists (select 1 from public.conta_respaldo_lfbg0u_sociedades) then raise exception '%: esta tanda ya se ha aplicado. No se toca nada.', v_que using errcode = 'DC301'; end if;
  if v_hoy < date '2026-12-30' or v_hoy > date '2026-12-31' then raise exception '%: hoy es %, y esta factura es de 2026.', v_que, v_hoy using errcode = 'DC302'; end if;
  select account_id into v_cuenta from public.company where id = v_q;

  -- LA GUARDA: lo medido el 30/12 ------------------------------------------------------------------------------------------
  if not exists (select 1 from public.conta_cobro_cliente k where k.company_id = v_q and k.party_id = v_party and k.codigo_cliente = 406)
     or not exists (select 1 from public.conta_cobro_cliente k where k.company_id = v_q and k.party_id = v_otro and k.codigo_cliente = 400) then
    raise exception '%: los clientes no tienen los códigos 406 y 400.', v_que using errcode = 'DC303'; end if;
  -- La rectificativa, emitida por una persona, por −667,00, de la 3130, y sin ningún cobro.
  select i.number_text into v_rnum from public.customer_invoice i where i.id = v_recti and i.company_id = v_q and i.status = 'emitida' and i.doc_type = 'rectificativa' and i.corrects_id = v_mala
     and i.party_id = v_otro and i.total = -667.00 and i.correction_kind = 'anular' and not exists (select 1 from public.customer_invoice_payment p where p.invoice_id = i.id)
     and exists (select 1 from public.customer_invoice m where m.id = v_mala and m.status = 'anulada');
  if v_rnum is null then raise exception '%: la rectificativa de la 2026/1/3130 no está emitida, o ya está saldada.', v_que using errcode = 'DC304'; end if;
  -- El ingreso, conciliado, y su asiento, en la 430 del otro cliente, pagando solo la 3130.
  perform 1 from public.bank_movement b where b.id = v_mov for update;
  select j.id into v_cobro from public.bank_movement b join public.bank_match k on k.movement_id = b.id and k.status = 'vivo'
    join public.journal_entry j on j.id = k.journal_entry_id and j.series = 4 and j.number = 376 and j.status = 'validado'
   where b.id = v_mov and b.company_id = v_q and b.op_date = date '2026-12-14' and b.amount = 667.00 and b.status = 'casado'
     and (select sum(x.credit - x.debit) from public.journal_line x join public.company_account a on a.id = x.company_account_id where x.entry_id = j.id and a.code = '43000400') = 667.00;
  if v_cobro is null or (select count(*) from public.customer_invoice_payment p where p.entry_id = v_cobro) <> 1
     or not exists (select 1 from public.customer_invoice_payment p where p.entry_id = v_cobro and p.invoice_id = v_mala and p.amount = 667.00)
     or (select count(*) from public.conta_gc_cobro_factura x where x.gc_id = v_clave or x.gc_id like v_clave || ':%') <> 1
     or not exists (select 1 from public.conta_gc_cobro_factura x where x.company_id = v_q and x.gc_id = v_clave and x.invoice_id = v_mala)
     or not exists (select 1 from public.conta_banco_decision d where d.company_id = v_q and d.clave = v_clave and d.decision = 'facturar' and d.antes is null) then
    raise exception '%: el ingreso del 14/12 no está como se midió.', v_que using errcode = 'DC305'; end if;
  select string_agg(t.code || ': ' || t.hay, ', ') into v_mal from (
    select c.code, c.medido, coalesce((select sum(x.debit - x.credit) from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
       where j.company_id = v_q and j.status in ('validado', 'anulado') and a.company_id = v_q and a.code = c.code), 0) hay
      from (values ('43000400', -667.00), ('43000406', 0)) c(code, medido)) t where t.hay <> t.medido;
  if v_mal is not null then raise exception '%: cuentas que no tienen el saldo medido: %.', v_que, v_mal using errcode = 'DC306'; end if;
  -- LA REGLA DE ORO. Nada nuevo de este cliente, ni en Sumied ni en Cegid; y ni Sociedades, ni cuentas, ni libros, ni junio, julio o agosto, facturados antes.
  select string_agg(coalesce(i.number_text, 'borrador'), ', ') into v_mal from public.customer_invoice i where i.company_id = v_q and i.party_id = v_party and i.doc_type = 'factura'
     and (i.status = 'borrador' or i.created_at >= timestamptz '2026-12-30 08:50+00' or (i.status = 'emitida' and i.issue_date >= date '2026-06-19' and i.number_text not in ('2026/1/2601', '2026/1/2808', '2026/1/3004')));
  if v_mal is not null then raise exception '%: hay facturas de este cliente que no se midieron: %.', v_que, v_mal using errcode = 'DC307'; end if;
  select string_agg(x.serie || '/' || x.codigo, ', ') into v_mal from public.conta_cegid_factura x
   where x.company_id = v_q and x.cliente = 406 and x.fecha_cegid >= 20260101 and x.total > 0
     and (not exists (select 1 from public.customer_invoice i where i.company_id = v_q and i.party_id = v_party and i.number_text = '2026/' || x.serie || '/' || x.codigo and i.total = x.total)
          or exists (select 1 from jsonb_array_elements(x.lineas) l where l ->> 'tituloConcepto' ~* 'sociedades|cuentas anuales|libros|suplido|junio|julio|agosto'));
  if v_mal is not null then raise exception '%: en Cegid puede que ya esté facturado, o hay una factura que no está en Sumied: %.', v_que, v_mal using errcode = 'DC308'; end if;

  -- 1 · LA DECISIÓN EQUIVOCADA, FUERA -----------------------------------------------------------------------------------------
  v_antes := public._conta_cobro_como(v_julio, v_cuenta);
  select jsonb_build_object('atado', to_jsonb(x), 'decision', to_jsonb(d), 'lineas', (select jsonb_agg(i.id) from public.conta_cegid_incidencia i where i.company_id = v_q and i.origen_clave = v_clave and i.estado = 'mandada'))
    into v_era from public.conta_gc_cobro_factura x join public.conta_banco_decision d on d.company_id = v_q and d.clave = v_clave where x.company_id = v_q and x.gc_id = v_clave;
  delete from public.conta_gc_cobro_factura x where x.company_id = v_q and x.gc_id = v_clave and x.invoice_id = v_mala;
  perform public.conta_banco_decision_deshacer(v_q, v_clave);
  if exists (select 1 from public.conta_cegid_incidencia i where i.company_id = v_q and i.origen_clave = v_clave and i.estado in ('mandando', 'mandada', 'facturada'))
     or exists (select 1 from public.conta_banco_decision d where d.company_id = v_q and d.clave = v_clave) then
    raise exception '%: la decisión equivocada no se ha podido deshacer.', v_que using errcode = 'DC309'; end if;

  -- 2 · LA FACTURA -----------------------------------------------------------------------------------------------------------
  if public._conta_cobro_cuenta_cliente(v_q, v_party, v_quien) is distinct from '43000406' then raise exception '%: la 430 del cliente no es la 43000406.', v_que using errcode = 'DC310'; end if;
  select id into strict v_iva21 from public.tax_rate where is_system and code = 'iva_general' and rate = 21;
  v_705 := public._conta_cobro_cuenta(v_q, '70500000', 'Prestaciones de servicios', v_quien);
  -- La cuenta de suplidos de este cliente, la 555 (Julio, 29/12).
  v_555 := public._conta_qbo_cuenta_suplido(v_q, v_party, 12153, null, true, v_quien);
  if not exists (select 1 from public.company_account a where a.id = v_555 and a.company_id = v_q and a.code like '555%' and a.code <> '55500000') then raise exception '%: la cuenta de suplidos no es una 555 del cliente.', v_que using errcode = 'DC320'; end if;
  v_g := public.conta_venta_guardar(v_q, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_hoy, 'serie', '1'),
    jsonb_build_array(jsonb_build_object('concepto', v_c1, 'cantidad', 1, 'precio', 247.08, 'descuento', 0, 'tipo_id', v_iva21, 'cuenta_id', v_705),
                      jsonb_build_object('concepto', v_c2, 'cantidad', 1, 'precio', 203.72, 'descuento', 0, 'tipo_id', v_iva21, 'cuenta_id', v_705)), v_quien);
  v_id := (v_g ->> 'id')::uuid;
  v_total := public._conta_cobro_cuota_exacta(v_id, jsonb_build_object('lineas', '[{"ivaCent": 5189}, {"ivaCent": 4278}]'::jsonb), (v_g ->> 'total')::numeric);
  if v_total <> 545.47 then raise exception '%: los servicios saldrían por % y no por 545,47.', v_que, v_total using errcode = 'DC311'; end if;
  insert into public.customer_invoice_suplido (account_id, company_id, invoice_id, position, concept, amount, company_account_id)
  select v_cuenta, v_q, v_id, x.i, x.s ->> 'frase', (x.s ->> 'cent')::numeric / 100, v_555 from jsonb_array_elements(v_sup) with ordinality x(s, i);
  if coalesce((public.verifactu_comprobar(v_id) ->> 'va')::boolean, false) then raise exception '%: la empresa envía sus facturas a Verifactu. No se emite nada.', v_que using errcode = 'DC312'; end if;
  v_e := public.conta_venta_emitir(v_id, v_quien);
  if round((v_e ->> 'total')::numeric * 100) <> 66700 then raise exception '%: la factura ha salido por %.', v_que, v_e ->> 'total' using errcode = 'DC313'; end if;
  select number_text into v_num from public.customer_invoice where id = v_id;
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
  values (v_q, v_cuenta, '2026-12', '1', 406, v_id, false, v_quien, jsonb_build_object('codigo', 406, 'suplidos', v_sup, 'mes_servicio', null,
    'filas', jsonb_build_array(jsonb_build_object('mes', null, 'tipo', 'linea', 'nombre', v_c1, 'cantidad', 1, 'precioCent', 24708, 'explicacion', null, 'importeCent', 24708),
                               jsonb_build_object('mes', null, 'tipo', 'linea', 'nombre', v_c2, 'cantidad', 1, 'precioCent', 20372, 'explicacion', null, 'importeCent', 20372)),
    'pago', jsonb_build_object('detalle', null, 'forma', 'Transferencia bancaria'), 'pagado', jsonb_build_object('cent', 66700, 'fecha', date '2026-12-14')));

  -- 3 · SU COBRO: un traspaso, que no toca el banco -------------------------------------------------------------------------------
  v_con := format('Cobro de la factura %s (transferencia del 14/12); estaba en otro cliente, rectificativa %s', v_num, v_rnum);
  v_r := public._journal_entry_proponer(v_q,
    jsonb_build_object('fecha', v_hoy, 'series', 3, 'concepto', v_con, 'source_type', 'manual', 'confianza', 'seguro', 'razones', '[]'::jsonb, 'party_id', v_party, 'porque', 'El cobro se apuntó en la cuenta de quien no era.'),
    jsonb_build_array(jsonb_build_object('cuenta', '43000400', 'debe', 667.00, 'haber', 0, 'concepto', v_con, 'comun', true, 'tercero_id', v_otro),
                      jsonb_build_object('cuenta', '43000406', 'debe', 0, 'haber', 667.00, 'concepto', v_con, 'comun', true, 'tercero_id', v_party)), '{}'::jsonb, v_quien, null);
  v_entry := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_entry, v_quien);
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_q, v_cuenta, v_clave, v_id);
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by, created_by_name, entry_id) values
    (v_cuenta, v_q, v_id, date '2026-12-14', 667.00, 'Banco', 'cobro:' || v_clave, v_julio, v_quien, v_entry),
    -- La rectificativa queda saldada: a nadie se le devuelve dinero.
    (v_cuenta, v_q, v_recti, v_hoy, -667.00, 'Banco', 'El cobro no era de este cliente: pasa a su cuenta', v_julio, v_quien, v_entry);
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, quien, antes)
  values (v_q, v_cuenta, v_clave, 'paga_factura', 406, '1/' || split_part(v_num, '/', 3), v_quien, jsonb_build_object('tanda', '20261230T1500_lfbg0u'));
  -- Al deshacer la decisión, su línea preparada quedó en «Falta decidir qué es»: ya está decidido.
  update public.conta_cobro_emision set cliente = 406, motivo = 'Paga la factura ' || v_num || '.' where company_id = v_q and clave = v_clave;
  insert into public.conta_respaldo_lfbg0u_sociedades (n, que, invoice_id, numero, entry_id, cent, clave, antes) values (1, 'La que sustituye a la 2026/1/3130', v_id, v_num, v_entry, 66700, v_clave, v_era);

  -- LO QUE HA SALIDO -------------------------------------------------------------------------------------------------------
  if not exists (select 1 from public.customer_invoice i join public.journal_entry j on j.id = i.entry_id and j.status = 'validado' where i.id = v_id and i.status = 'emitida' and i.issue_date = v_hoy and i.sent_at is null
                    and i.base = 450.80 and i.tax = 94.67 and i.withholding_amount = 0 and i.total = 667.00 and i.party_id = v_party
                    and (select sum(x.credit - x.debit) from public.journal_line x where x.entry_id = j.id and x.company_account_id = v_555) = 121.53) then
    raise exception '%: la factura no ha salido bien (%).', v_que, v_num using errcode = 'DC314'; end if;
  select string_agg(t.code || ': ' || t.hay, ', ') into v_mal from (
    select c.code, coalesce((select sum(x.debit - x.credit) from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
       where j.company_id = v_q and j.status in ('validado', 'anulado') and a.company_id = v_q and a.code = c.code), 0) hay from (values ('43000400'), ('43000406')) c(code)) t where t.hay <> 0;
  if v_mal is not null then raise exception '%: cuentas que no quedan a cero: %.', v_que, v_mal using errcode = 'DC315'; end if;
  select string_agg(i.number_text, ', ') into v_mal from public.customer_invoice i where i.id in (v_id, v_recti, v_mala) and i.total <> (select coalesce(sum(p.amount), 0) from public.customer_invoice_payment p where p.invoice_id = i.id);
  if v_mal is not null then raise exception '%: sin saldar: %.', v_que, v_mal using errcode = 'DC316'; end if;
  select count(*) into v_n from public.journal_entry j where j.company_id = v_q and j.validated_by_name = v_quien;
  if v_n <> 2 then raise exception '%: se han hecho % asientos y tocan dos.', v_que, v_n using errcode = 'DC317'; end if;
  if exists (select 1 from public._conta_cobrado_sin_factura(v_q, date '2026-11-01') x where x.cent > 0 and x.clave = v_clave) then raise exception '%: el cobro sigue sin factura.', v_que using errcode = 'DC318'; end if;
  if not coalesce((public.conta_qbo_relacion_del_mes(v_q, date '2026-12-01') ->> 'cuadra')::boolean, false) then raise exception '%: los cobros y las facturas de diciembre de QBO dejan de cuadrar.', v_que using errcode = 'DC319'; end if;
  perform public._conta_cobro_dejar(v_antes);
  raise notice '%: % emitida, con su cobro, y la % saldada.', v_que, v_num, v_rnum;
end $$;

set constraints all immediate;
