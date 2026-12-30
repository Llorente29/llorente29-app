-- supabase/migrations/20261230T1400_lfbg0u_qbo_julio_y_borrador.sql
--
-- QBO · DICIEMBRE, TERCERA PARTE: UNA FACTURA MÁS DE LO COBRADO (41,00 €) Y UNA RECTIFICATIVA EN BORRADOR. Solo QBO (58e574ec-…).
-- Julio, 30/12, 9:50: «de diciembre, las facturas a emitir que esten perfectamente claras, hazlo», y 9:51: «incluye lo que tengas 100% de seguridad del punto 3 y 4».
-- Ni nombres de clientes ni N.I.F. aquí (T11): se leen de la base.
--
--   1 · Emite, con la fecha de hoy y SIN enviarla, la factura de lo que faltaba de la gestoría de julio de un cliente: 41,00. Julio son 121,00, y 80,00 ya están en la 2026/1/2259.
--       De dónde sale: QBO se lo reclamó por correo el 12/12, 121,00 de julio (el recibo del 03/08 se devolvió) menos 80,00 que el cliente pagó al Registro, y lo ingresó a los tres días.
--       Su cobro (15/12) ya está apuntado en la 430 de ese cliente (asiento 3/311): se aplica ese, no se apunta otro.
--   2 · Deja EN BORRADOR la rectificativa que anula la 2026/1/3130 (667,00), hecha por error a otro cliente. La emite Julio desde la pantalla: aquí no se emite ni se mueve su cobro.
--
-- NO devuelve dinero a nadie, no envía nada a clientes ni a Hacienda, y no toca una factura ya emitida ni un asiento que ya esté.
-- PARA, sin tocar nada, si algo no es lo medido el 30/12: el cobro cambia o ya tiene factura, el cliente tiene una factura nueva en Sumied o en Cegid (la regla de oro, Julio 22/12),
-- julio ya está entero, un saldo no es el que era, o no suma.
--
-- autorizo: 20261230T1400_lfbg0u_qbo_julio_y_borrador.sql (Julio, 30/12, 9:50 y 9:51).
-- SIN VUELTA ATRÁS, a propósito: una factura emitida no se borra; se corrige con su rectificativa. El borrador se borra desde la pantalla.

create table if not exists public.conta_respaldo_lfbg0u_julio (
  n          int primary key,
  que        text not null,
  invoice_id uuid not null,
  numero     text,
  cent       bigint not null,
  clave      text not null,
  at         timestamptz not null default now()
);
comment on table public.conta_respaldo_lfbg0u_julio is
  'QBO · la factura de julio y el borrador de rectificativa de la 20261230T1400. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_lfbg0u_julio enable row level security;
revoke all on public.conta_respaldo_lfbg0u_julio from public, anon, authenticated;

-- Los mismos cerrojos que toman la traída de Cegid, «Facturar el mes» y el proceso de cobros: ninguno trabaja a la vez.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_x36_cobros:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));

do $$
declare
  v_q      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_julio  constant uuid := 'e298629b-9d34-4d62-9a00-ff7c3fa29a1a';
  v_quien  constant text := 'Claude (encargo de Julio, 30/12, resto de julio)';
  v_que    constant text := 'QBO · resto de julio y borrador';
  v_party  constant uuid := '01cad2f5-5265-4838-807b-8c0c757be629';
  v_mov    constant uuid := 'b29053d1-7b6e-4a7f-b024-48cf370618d2';
  v_clave  constant text := 'mov:b29053d1-7b6e-4a7f-b024-48cf370618d2';
  v_mala   constant uuid := 'c52fa6fb-323d-4a0d-ac7f-e2ff65fc281a';
  v_con    constant text := 'Servicios contables y fiscales · julio 2026, resto (lo demás, en la 2026/1/2259)';
  v_hoy    constant date := (now() at time zone 'Europe/Madrid')::date;
  v_cuenta uuid; v_antes jsonb; v_entry uuid; v_iva21 uuid; v_g jsonb; v_e jsonb; v_id uuid; v_recti uuid; v_num text; v_mal text; v_total numeric; v_s numeric; v_n int;
begin
  if not exists (select 1 from public.company where id = v_q) then raise notice '%: aquí no está QBO: nada que hacer.', v_que; return; end if;
  if exists (select 1 from public.conta_respaldo_lfbg0u_julio) then raise exception '%: esta tanda ya se ha aplicado. No se toca nada.', v_que using errcode = 'DC201'; end if;
  if v_hoy < date '2026-12-30' or v_hoy > date '2026-12-31' then raise exception '%: hoy es %, y esta factura es de 2026.', v_que, v_hoy using errcode = 'DC202'; end if;
  select account_id into v_cuenta from public.company where id = v_q;

  -- LA GUARDA: lo medido el 30/12 ------------------------------------------------------------------------------------------
  if not exists (select 1 from public.conta_cobro_cliente k where k.company_id = v_q and k.party_id = v_party and k.codigo_cliente = 712) then
    raise exception '%: el cliente no tiene el código 712.', v_que using errcode = 'DC203'; end if;
  -- El ingreso, conciliado, y su asiento, validado, en la 430 de este cliente.
  perform 1 from public.bank_movement b where b.id = v_mov for update;
  select j.id into v_entry from public.bank_movement b join public.bank_match k on k.movement_id = b.id and k.status = 'vivo'
    join public.journal_entry j on j.id = k.journal_entry_id and j.series = 3 and j.number = 311 and j.status = 'validado'
   where b.id = v_mov and b.company_id = v_q and b.op_date = date '2026-12-15' and b.amount = 41.00 and b.status = 'casado'
     and (select sum(x.credit - x.debit) from public.journal_line x join public.company_account a on a.id = x.company_account_id where x.entry_id = j.id and a.code = '43000712') = 41.00;
  if v_entry is null then raise exception '%: el ingreso del 15/12 no está como se midió.', v_que using errcode = 'DC204'; end if;
  if exists (select 1 from public.conta_gc_cobro_factura x where x.gc_id = v_clave or x.gc_id like v_clave || ':%')
     or exists (select 1 from public.conta_qbo_simplificada_emitida x where x.clave = v_clave or x.clave like v_clave || ':%')
     or exists (select 1 from public.conta_banco_decision x where x.company_id = v_q and x.clave = v_clave)
     or exists (select 1 from public.customer_invoice_payment p where p.entry_id = v_entry) then
    raise exception '%: el ingreso del 15/12 ya tiene factura o algo decidido.', v_que using errcode = 'DC205'; end if;
  select coalesce(sum(x.debit - x.credit), 0) into v_s from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
   where j.company_id = v_q and j.status in ('validado', 'anulado') and a.company_id = v_q and a.code = '43000712';
  if v_s <> -41.00 then raise exception '%: la 43000712 tiene % y no −41,00.', v_que, v_s using errcode = 'DC206'; end if;
  -- LA REGLA DE ORO. De julio solo están los 66,11 (80,00 con I.V.A.) de la 2259: la 2258, igual, se anuló con la 2026/2/29. Y nada nuevo de este cliente, ni en Sumied ni en Cegid.
  select string_agg(x.serie || '/' || x.codigo || ' ' || round((l ->> 'importe')::numeric, 2), ', ' order by x.codigo) into v_mal
    from public.conta_cegid_factura x cross join lateral jsonb_array_elements(x.lineas) l
   where x.company_id = v_q and x.cliente = 712 and x.fecha_cegid >= 20260701 and l ->> 'tituloConcepto' ilike '%julio%';
  if v_mal is distinct from '1/2258 66.11, 1/2259 66.11' then raise exception '%: en Cegid, julio no está como se midió: %.', v_que, v_mal using errcode = 'DC207'; end if;
  if not exists (select 1 from public.customer_invoice i join public.customer_invoice o on o.company_id = v_q and o.party_id = v_party and o.number_text = '2026/2/29' and o.status = 'emitida' and o.total = -662.50
                  where i.company_id = v_q and i.party_id = v_party and i.number_text = '2026/1/2259' and i.status = 'emitida' and i.total = 662.50) then
    raise exception '%: la 2026/1/2259 o la 2026/2/29 no están como se midieron.', v_que using errcode = 'DC208'; end if;
  select string_agg(coalesce(i.number_text, 'borrador'), ', ') into v_mal from public.customer_invoice i where i.company_id = v_q and i.party_id = v_party and i.doc_type = 'factura'
     and (i.status = 'borrador' or i.created_at >= timestamptz '2026-12-30 08:50+00' or (i.status = 'emitida' and i.issue_date >= date '2026-07-01' and i.total = 41.00));
  if v_mal is not null then raise exception '%: hay facturas nuevas de este cliente: %.', v_que, v_mal using errcode = 'DC209'; end if;
  select string_agg(x.serie || '/' || x.codigo, ', ') into v_mal from public.conta_cegid_factura x
   where x.company_id = v_q and x.cliente = 712 and x.fecha_cegid >= 20260701 and x.total > 0
     and not exists (select 1 from public.customer_invoice i where i.company_id = v_q and i.party_id = v_party and i.number_text = '2026/' || x.serie || '/' || x.codigo and i.total = x.total);
  if v_mal is not null then raise exception '%: Cegid tiene facturas de este cliente que no están en Sumied: %.', v_que, v_mal using errcode = 'DC210'; end if;
  -- La que se anula: emitida, por 667,00, cobrada con su ingreso, y sin ninguna rectificativa.
  if not exists (select 1 from public.customer_invoice i where i.id = v_mala and i.company_id = v_q and i.number_text = '2026/1/3130' and i.status = 'emitida' and i.doc_type = 'factura' and i.total = 667.00
                    and not exists (select 1 from public.customer_invoice z where z.corrects_id = i.id)
                    and (select sum(p.amount) from public.customer_invoice_payment p where p.invoice_id = i.id) = 667.00) then
    raise exception '%: la 2026/1/3130 no está como se midió.', v_que using errcode = 'DC211'; end if;

  -- 1 · LA FACTURA -----------------------------------------------------------------------------------------------------------
  v_antes := public._conta_cobro_como(v_julio, v_cuenta);
  if public._conta_cobro_cuenta_cliente(v_q, v_party, v_quien) is distinct from '43000712' then raise exception '%: la 430 del cliente no es la 43000712.', v_que using errcode = 'DC212'; end if;
  select id into strict v_iva21 from public.tax_rate where is_system and code = 'iva_general' and rate = 21;
  -- 41,00 / 1,21 = 33,8843: el precio con cuatro decimales y la cuota al céntimo (33,88 + 7,12), como la 2026/1/3149.
  v_g := public.conta_venta_guardar(v_q, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_hoy, 'serie', '1'),
    jsonb_build_array(jsonb_build_object('concepto', v_con, 'cantidad', 1, 'precio', 33.8843, 'descuento', 0, 'tipo_id', v_iva21,
      'cuenta_id', public._conta_cobro_cuenta(v_q, '70500000', 'Prestaciones de servicios', v_quien))), v_quien);
  v_id := (v_g ->> 'id')::uuid;
  v_total := public._conta_cobro_cuota_exacta(v_id, jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('ivaCent', 712))), (v_g ->> 'total')::numeric);
  if v_total <> 41.00 then raise exception '%: la factura saldría por % y no por 41,00.', v_que, v_total using errcode = 'DC213'; end if;
  if coalesce((public.verifactu_comprobar(v_id) ->> 'va')::boolean, false) then raise exception '%: la empresa envía sus facturas a Verifactu. No se emite nada.', v_que using errcode = 'DC214'; end if;
  v_e := public.conta_venta_emitir(v_id, v_quien);
  select number_text into v_num from public.customer_invoice where id = v_id;
  insert into public.conta_factura_sumied_emitida (company_id, account_id, mes, serie, cliente, invoice_id, prueba, emitida_por, pdf_datos)
  values (v_q, v_cuenta, '2026-12', '1', 712, v_id, false, v_quien, jsonb_build_object('codigo', 712, 'suplidos', '[]'::jsonb, 'mes_servicio', 'julio 2026',
    'filas', jsonb_build_array(jsonb_build_object('mes', null, 'tipo', 'linea', 'nombre', v_con, 'cantidad', 1, 'precioCent', 3388, 'explicacion', null, 'importeCent', 3388)),
    'pago', jsonb_build_object('detalle', null, 'forma', 'Transferencia bancaria'), 'pagado', jsonb_build_object('cent', 4100, 'fecha', date '2026-12-15')));
  -- Su cobro, el que ya está apuntado, y qué paga ese ingreso, para «Facturar el mes».
  insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_q, v_cuenta, v_clave, v_id);
  insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by, created_by_name, entry_id)
  values (v_cuenta, v_q, v_id, date '2026-12-15', 41.00, 'Banco', 'cobro:' || v_clave, v_julio, v_quien, v_entry);
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, cliente, factura, quien, antes)
  values (v_q, v_cuenta, v_clave, 'paga_factura', 712, '1/' || split_part(v_num, '/', 3), v_quien, jsonb_build_object('tanda', '20261230T1400_lfbg0u'));

  -- 2 · LA RECTIFICATIVA DE LA 3130, EN BORRADOR -------------------------------------------------------------------------------
  v_recti := (public.conta_venta_corregir(v_mala, 'anular', 'La factura se hizo por error a este cliente: el servicio no es suyo', v_quien) ->> 'id')::uuid;
  insert into public.conta_respaldo_lfbg0u_julio (n, que, invoice_id, numero, cent, clave) values
    (1, 'Resto de la gestoría de julio', v_id, v_num, 4100, v_clave), (2, 'Rectificativa en borrador', v_recti, null, -66700, '2026/1/3130');

  -- LO QUE HA SALIDO -------------------------------------------------------------------------------------------------------
  if not exists (select 1 from public.customer_invoice i join public.journal_entry j on j.id = i.entry_id and j.status = 'validado' where i.id = v_id and i.status = 'emitida' and i.issue_date = v_hoy
                    and i.sent_at is null and i.base = 33.88 and i.tax = 7.12 and i.withholding_amount = 0 and i.total = 41.00 and i.party_id = v_party
                    and (select sum(p.amount) from public.customer_invoice_payment p where p.invoice_id = i.id) = i.total) then
    raise exception '%: la factura no ha salido bien (%).', v_que, v_num using errcode = 'DC215'; end if;
  if not exists (select 1 from public.customer_invoice i where i.id = v_recti and i.status = 'borrador' and i.doc_type = 'rectificativa' and i.number is null and i.series_code = '2' and i.total = -667.00 and i.corrects_id = v_mala) then
    raise exception '%: la rectificativa de la 2026/1/3130 no queda en borrador por −667,00.', v_que using errcode = 'DC216'; end if;
  select coalesce(sum(x.debit - x.credit), 0) into v_s from public.journal_line x join public.journal_entry j on j.id = x.entry_id join public.company_account a on a.id = x.company_account_id
   where j.company_id = v_q and j.status in ('validado', 'anulado') and a.company_id = v_q and a.code = '43000712';
  if v_s <> 0 then raise exception '%: la 43000712 queda en % y no a cero.', v_que, v_s using errcode = 'DC217'; end if;
  select count(*) into v_n from public.journal_entry j where j.company_id = v_q and j.validated_by_name = v_quien;
  if v_n <> 1 then raise exception '%: se han hecho % asientos y solo toca el de la factura.', v_que, v_n using errcode = 'DC218'; end if;
  if exists (select 1 from public._conta_cobrado_sin_factura(v_q, date '2026-11-01') x where x.cent > 0 and x.clave = v_clave) then raise exception '%: el cobro sigue sin factura.', v_que using errcode = 'DC219'; end if;
  if not coalesce((public.conta_qbo_relacion_del_mes(v_q, date '2026-12-01') ->> 'cuadra')::boolean, false) then raise exception '%: los cobros y las facturas de diciembre de QBO dejan de cuadrar.', v_que using errcode = 'DC220'; end if;
  perform public._conta_cobro_dejar(v_antes);
  raise notice '%: % emitida, y el borrador que anula la 2026/1/3130.', v_que, v_num;
end $$;

set constraints all immediate;
