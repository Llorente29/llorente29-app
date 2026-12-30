-- supabase/migrations/20261230T1600_lfbg0u_qbo_rentas_a_su_nombre.sql
--
-- QBO · DICIEMBRE, QUINTA PARTE: LA FACTURA DE DOS RENTAS (170,00 €), A NOMBRE DE QUIEN LAS PIDIÓ. Solo QBO (58e574ec-…).
-- Julio, 30/12, 14:39, a «¿a nombre de quién hago la factura?»: al administrador (no a su empresa, que las pagó). Y las de la mañana: 9:50 «de diciembre, las facturas a emitir
-- que esten perfectamente claras, hazlo», 9:51.
-- Ni apellidos ni N.I.F. aquí (T11): el cliente lo da de alta Julio en la pantalla, y esta tanda lo reconoce porque su N.I.F. es el del «DNI/NIE Socio 1» de la ficha
-- 929 de Bitrix. Cotejado el 30/12 con la declaración presentada a su nombre: es el suyo.
--
-- Son sus declaraciones de la renta de 2023 y de 2025, personales. El 10/12 las pagó la empresa (código 542) con una transferencia de 170,00: dos de 85,00, que son
-- 70,25 + 14,75 de I.V.A. cada una. Lo cobrado antes de acabar el trabajo también se factura: el I.V.A. nace al cobrarlo.
--
--   1 · Emite esa factura con la fecha de hoy, SIN enviarla. Sin domicilio: a un particular no hace falta ponérselo (R.D. 1619/2012, art. 6.1.e).
--   2 · Pasa el cobro de la 430 de la empresa a la suya (un traspaso: el banco no se toca) y lo aplica.
--
-- NO devuelve dinero a nadie, no envía nada a clientes ni a Hacienda, y no toca una factura ya emitida ni un asiento que ya esté.
-- PARA, sin tocar nada, si el cliente no está dado de alta (uno y solo uno con ese N.I.F.), si el cobro no está como se midió, si ya tiene una factura de esto (en Sumied o en Cegid; la regla
-- de oro, Julio 22/12) o si no suma.
--
-- autorizo: 20261230T1600_lfbg0u_qbo_rentas_a_su_nombre.sql (Julio, 30/12, 14:39).
-- destruye: delete en conta_banco_decision (la de ese cobro, que decía «facturar a la empresa» y se vuelve a poner bien; lo de antes queda en «antes»); conta_cobro_emision (su línea se pone al
--           día). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: una factura emitida no se borra; se corrige con su rectificativa.

create table if not exists public.conta_respaldo_lfbg0u_rentas (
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
comment on table public.conta_respaldo_lfbg0u_rentas is
  'QBO · la factura de dos rentas a nombre de quien las pidió y su cobro, de la 20261230T1600. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_lfbg0u_rentas enable row level security;
revoke all on public.conta_respaldo_lfbg0u_rentas from public, anon, authenticated;

-- Los mismos cerrojos que toman la traída de Cegid, «Facturar el mes» y el proceso de cobros: ninguno trabaja a la vez.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_x36_cobros:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));

do $$
declare
  v_q      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_julio  constant uuid := 'e298629b-9d34-4d62-9a00-ff7c3fa29a1a';
  v_quien  constant text := 'Claude (encargo de Julio, 30/12, las rentas a su nombre)';
  v_que    constant text := 'QBO · las rentas a su nombre';
  v_empresa constant uuid := '69d555fa-a0b3-4858-86f8-9c485c15713d';
  v_mov    constant uuid := 'f28d9a5f-e6c0-4629-bb82-ff6309520946';
  v_clave  constant text := 'mov:f28d9a5f-e6c0-4629-bb82-ff6309520946';
  v_c1     constant text := 'Declaración de la renta de 2023';
  v_c2     constant text := 'Declaración de la renta de 2025';
  v_hoy    constant date := (now() at time zone 'Europe/Madrid')::date;
  v_cuenta uuid; v_party uuid; v_nif text; v_cod int; v_430 text; v_antes jsonb; v_era jsonb; v_cobro uuid; v_entry uuid; v_iva21 uuid; v_705 uuid; v_g jsonb; v_e jsonb; v_r jsonb; v_id uuid;
  v_num text; v_con text; v_mal text; v_total numeric; v_n int;
begin
  if not exists (select 1 from public.company where id = v_q) then raise notice '%: aquí no está QBO: nada que hacer.', v_que; return; end if;
  if exists (select 1 from public.conta_respaldo_lfbg0u_rentas) then raise exception '%: esta tanda ya se ha aplicado. No se toca nada.', v_que using errcode = 'DC401'; end if;
  if v_hoy < date '2026-12-30' or v_hoy > date '2026-12-31' then raise exception '%: hoy es %, y esta factura es de 2026.', v_que, v_hoy using errcode = 'DC402'; end if;
  select account_id into v_cuenta from public.company where id = v_q;

  -- LA GUARDA: lo medido el 30/12 ------------------------------------------------------------------------------------------
  -- El cliente, dado de alta por una persona: uno y solo uno con el N.I.F. del administrador, y con nombre y apellidos.
  select upper(btrim(b.datos ->> 'UF_CRM_67BF4277D3AAC')) into v_nif from public.conta_crm_bitrix_crudo b where b.account_id = v_cuenta and b.tipo = 'company' and b.bitrix_id = '929';
  if coalesce(v_nif, '') !~ '^([0-9]{8}|[XYZ][0-9]{7})[A-Z]$' then raise exception '%: la ficha de Bitrix no trae el N.I.F. del administrador.', v_que using errcode = 'DC403'; end if;
  select count(*), (array_agg(p.id))[1] into v_n, v_party from public.party p where p.account_id = v_cuenta and p.archived_at is null and public._conta_nif_clave(p.tax_id) = public._conta_nif_clave(v_nif);
  if v_n <> 1 or not exists (select 1 from public.party p where p.id = v_party and array_length(regexp_split_to_array(btrim(p.name), '\s+'), 1) >= 3) then
    raise exception '%: el administrador no está dado de alta como cliente con su nombre completo (fichas con su N.I.F.: %).', v_que, v_n using errcode = 'DC404'; end if;
  if not exists (select 1 from public.conta_cobro_cliente k where k.company_id = v_q and k.party_id = v_empresa and k.codigo_cliente = 542) then
    raise exception '%: la empresa no tiene el código 542.', v_que using errcode = 'DC405'; end if;
  -- El ingreso, conciliado, y su asiento, en la 430 de la empresa, sin aplicar a nada.
  perform 1 from public.bank_movement b where b.id = v_mov for update;
  select j.id into v_cobro from public.bank_movement b join public.bank_match k on k.movement_id = b.id and k.status = 'vivo'
    join public.journal_entry j on j.id = k.journal_entry_id and j.series = 3 and j.number = 309 and j.status = 'validado'
   where b.id = v_mov and b.company_id = v_q and b.op_date = date '2026-12-10' and b.amount = 170.00 and b.status = 'casado'
     and (select sum(x.credit - x.debit) from public.journal_line x join public.company_account a on a.id = x.company_account_id where x.entry_id = j.id and a.code = '43000542') = 170.00;
  if v_cobro is null or exists (select 1 from public.customer_invoice_payment p where p.entry_id = v_cobro)
     or exists (select 1 from public.conta_gc_cobro_factura x where x.gc_id = v_clave or x.gc_id like v_clave || ':%')
     or exists (select 1 from public.conta_qbo_simplificada_emitida x where x.clave like v_clave || '%')
     or exists (select 1 from public.conta_cegid_incidencia x where x.company_id = v_q and x.origen_clave = v_clave and x.estado <> 'deshecha')
     or not exists (select 1 from public.conta_banco_decision d where d.company_id = v_q and d.clave = v_clave and d.decision = 'facturar' and d.cliente = 542 and d.antes is null) then
    raise exception '%: el ingreso del 10/12 no está como se midió.', v_que using errcode = 'DC406'; end if;
  if (select coalesce(sum(x.debit - x.credit), 0) from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
       where j.company_id = v_q and j.status in ('validado', 'anulado') and a.company_id = v_q and a.code = '43000542') <> -170.00 then
    raise exception '%: la 43000542 no tiene los −170,00 medidos.', v_que using errcode = 'DC407'; end if;
  -- LA REGLA DE ORO. Ni él ni su empresa tienen estas rentas facturadas, ni en Sumied ni en Cegid; y él, ninguna factura este año.
  select string_agg(coalesce(i.number_text, 'borrador'), ', ') into v_mal from public.customer_invoice i where i.company_id = v_q and i.issue_date >= date '2026-01-01'
     and (i.party_id = v_party or (i.party_id = v_empresa and (i.created_at >= timestamptz '2026-12-30 08:50+00' or exists (select 1 from public.customer_invoice_line l where l.invoice_id = i.id and l.concept ~* 'renta|irpf'))));
  if v_mal is not null then raise exception '%: puede que ya esté facturado: %.', v_que, v_mal using errcode = 'DC408'; end if;
  select string_agg(x.serie || '/' || x.codigo, ', ') into v_mal from public.conta_cegid_factura x where x.company_id = v_q and x.fecha_cegid >= 20260101
     and (public._conta_nif_clave(x.nif) = public._conta_nif_clave(v_nif) or (x.cliente = 542 and exists (select 1 from jsonb_array_elements(x.lineas) l where l ->> 'tituloConcepto' ~* 'renta|irpf')));
  if v_mal is not null then raise exception '%: en Cegid puede que ya esté facturado: %.', v_que, v_mal using errcode = 'DC409'; end if;

  -- 1 · LA DECISIÓN DE ANTES (a la empresa), FUERA -------------------------------------------------------------------------------
  v_antes := public._conta_cobro_como(v_julio, v_cuenta);
  select jsonb_build_object('decision', to_jsonb(d)) into v_era from public.conta_banco_decision d where d.company_id = v_q and d.clave = v_clave;
  perform public.conta_banco_decision_deshacer(v_q, v_clave);
  if exists (select 1 from public.conta_banco_decision d where d.company_id = v_q and d.clave = v_clave) then raise exception '%: la decisión de antes no se ha podido deshacer.', v_que using errcode = 'DC410'; end if;

  -- 2 · LA FACTURA -----------------------------------------------------------------------------------------------------------
  v_430 := public._conta_cobro_cuenta_cliente(v_q, v_party, v_quien);
  select codigo_cliente into v_cod from public.conta_cobro_cliente where company_id = v_q and party_id = v_party;
  if v_430 is distinct from '430' || lpad(v_cod::text, 5, '0') then raise exception '%: el código % no es el de la %.', v_que, v_cod, v_430 using errcode = 'DC411'; end if;
  -- El código no puede ser el de otro cliente en el Cegid de QBO.
  if exists (select 1 from public.conta_cegid_cliente c where c.company_id = v_q and c.codigo = v_cod and public._conta_nif_clave(c.nif) is distinct from public._conta_nif_clave(v_nif)) then
    raise exception '%: el código % ya es de otro en Cegid.', v_que, v_cod using errcode = 'DC412'; end if;
  select id into strict v_iva21 from public.tax_rate where is_system and code = 'iva_general' and rate = 21;
  v_705 := public._conta_cobro_cuenta(v_q, '70500000', 'Prestaciones de servicios', v_quien);
  v_g := public.conta_venta_guardar(v_q, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_hoy, 'serie', '1'),
    jsonb_build_array(jsonb_build_object('concepto', v_c1, 'cantidad', 1, 'precio', 70.25, 'descuento', 0, 'tipo_id', v_iva21, 'cuenta_id', v_705),
                      jsonb_build_object('concepto', v_c2, 'cantidad', 1, 'precio', 70.25, 'descuento', 0, 'tipo_id', v_iva21, 'cuenta_id', v_705)), v_quien);
  v_id := (v_g ->> 'id')::uuid;
  v_total := public._conta_cobro_cuota_exacta(v_id, jsonb_build_object('lineas', '[{"ivaCent": 1475}, {"ivaCent": 1475}]'::jsonb), (v_g ->> 'total')::numeric);
  if v_total <> 170.00 then raise exception '%: la factura saldría por % y no por 170,00.', v_que, v_total using errcode = 'DC413'; end if;
  if coalesce((public.verifactu_comprobar(v_id) ->> 'va')::boolean, false) then raise exception '%: la empresa envía sus facturas a Verifactu. No se emite nada.', v_que using errcode = 'DC414'; end if;
  v_e := public.conta_venta_emitir(v_id, v_quien);
  if round((v_e ->> 'total')::numeric * 100) <> 17000 then raise exception '%: la factura ha salido por %.', v_que, v_e ->> 'total' using errcode = 'DC415'; end if;
  select number_text into v_num from public.customer_invoice where id = v_id;
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
  values (v_q, v_cuenta, '2026-12', '1', v_cod, v_id, false, v_quien, jsonb_build_object('codigo', v_cod, 'suplidos', '[]'::jsonb, 'mes_servicio', null,
    'filas', jsonb_build_array(jsonb_build_object('mes', null, 'tipo', 'linea', 'nombre', v_c1, 'cantidad', 1, 'precioCent', 7025, 'explicacion', null, 'importeCent', 7025),
                               jsonb_build_object('mes', null, 'tipo', 'linea', 'nombre', v_c2, 'cantidad', 1, 'precioCent', 7025, 'explicacion', null, 'importeCent', 7025)),
    'pago', jsonb_build_object('detalle', null, 'forma', 'Transferencia bancaria'), 'pagado', jsonb_build_object('cent', 17000, 'fecha', date '2026-12-10')));

  -- 3 · SU COBRO: un traspaso, que no toca el banco -------------------------------------------------------------------------------
  v_con := format('Cobro de la factura %s (transferencia del 10/12, que hizo su empresa)', v_num);
  v_r := public._journal_entry_proponer(v_q,
    jsonb_build_object('fecha', v_hoy, 'series', 3, 'concepto', v_con, 'source_type', 'manual', 'confianza', 'seguro', 'razones', '[]'::jsonb, 'party_id', v_party, 'porque', 'La empresa pagó las rentas de su administrador.'),
    jsonb_build_array(jsonb_build_object('cuenta', '43000542', 'debe', 170.00, 'haber', 0, 'concepto', v_con, 'comun', true, 'tercero_id', v_empresa),
                      jsonb_build_object('cuenta', v_430, 'debe', 0, 'haber', 170.00, 'concepto', v_con, 'comun', true, 'tercero_id', v_party)), '{}'::jsonb, v_quien, null);
  v_entry := (v_r ->> 'id')::uuid;
  perform public._journal_entry_validar(v_entry, v_quien);
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_q, v_cuenta, v_clave, v_id);
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by, created_by_name, entry_id) values
    (v_cuenta, v_q, v_id, date '2026-12-10', 170.00, 'Banco', 'cobro:' || v_clave, v_julio, v_quien, v_entry);
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, quien, antes)
  values (v_q, v_cuenta, v_clave, 'paga_factura', v_cod, '1/' || split_part(v_num, '/', 3), v_quien, jsonb_build_object('tanda', '20261230T1600_lfbg0u'));
  update public.conta_cobro_emision set cliente = v_cod, motivo = 'Paga la factura ' || v_num || '.' where company_id = v_q and clave = v_clave;
  insert into public.conta_respaldo_lfbg0u_rentas (n, que, invoice_id, numero, entry_id, cent, clave, antes) values (1, 'Las rentas de 2023 y 2025', v_id, v_num, v_entry, 17000, v_clave, v_era);

  -- LO QUE HA SALIDO -------------------------------------------------------------------------------------------------------
  if not exists (select 1 from public.customer_invoice i join public.journal_entry j on j.id = i.entry_id and j.status = 'validado' where i.id = v_id and i.status = 'emitida' and i.issue_date = v_hoy and i.sent_at is null
                    and i.base = 140.50 and i.tax = 29.50 and i.withholding_amount = 0 and i.total = 170.00 and i.party_id = v_party and public._conta_nif_clave(i.customer ->> 'nif') = public._conta_nif_clave(v_nif)
                    and array_length(regexp_split_to_array(btrim(coalesce(i.customer ->> 'nombre', '')), '\s+'), 1) >= 3 and (select sum(p.amount) from public.customer_invoice_payment p where p.invoice_id = i.id) = 170.00) then
    raise exception '%: la factura no ha salido bien (%).', v_que, v_num using errcode = 'DC416'; end if;
  select string_agg(t.code || ': ' || t.hay, ', ') into v_mal from (
    select c.code, coalesce((select sum(x.debit - x.credit) from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
       where j.company_id = v_q and j.status in ('validado', 'anulado') and a.company_id = v_q and a.code = c.code), 0) hay from (values ('43000542'), (v_430)) c(code)) t where t.hay <> 0;
  if v_mal is not null then raise exception '%: cuentas que no quedan a cero: %.', v_que, v_mal using errcode = 'DC417'; end if;
  select count(*) into v_n from public.journal_entry j where j.company_id = v_q and j.validated_by_name = v_quien;
  if v_n <> 2 then raise exception '%: se han hecho % asientos y tocan dos.', v_que, v_n using errcode = 'DC418'; end if;
  if exists (select 1 from public._conta_cobrado_sin_factura(v_q, date '2026-11-01') x where x.cent > 0 and x.clave = v_clave) then raise exception '%: el cobro sigue sin factura.', v_que using errcode = 'DC419'; end if;
  if not coalesce((public.conta_qbo_relacion_del_mes(v_q, date '2026-12-01') ->> 'cuadra')::boolean, false) then raise exception '%: los cobros y las facturas de diciembre de QBO dejan de cuadrar.', v_que using errcode = 'DC420'; end if;
  perform public._conta_cobro_dejar(v_antes);
  raise notice '%: % emitida, con su cobro.', v_que, v_num;
end $$;

set constraints all immediate;
