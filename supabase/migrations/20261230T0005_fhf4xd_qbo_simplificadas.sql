-- supabase/migrations/20261230T0005_fhf4xd_qbo_simplificadas.sql
--
-- QBO · CERRAR NOVIEMBRE: lo cobrado con tarjeta el 25/11 sin factura, y el abono de lo devuelto el 11/11. Solo la empresa de QBO (58e574ec-…).
-- Julio, 29/12 23:28, a «¿Emito las tres facturas de noviembre que faltan en QBO?»: «Emitir las tres». Ni nombres de personas ni NIF aquí (T11).
--
--   1 · Dos facturas SIMPLIFICADAS de 96,80 (80,00 + 16,80 de IVA), de la serie S y sin destinatario, como las S/1 a S/4. Fecha de hoy y fecha de operación el 25/11,
--       el día que se cobraron. No se envían a nadie.
--   2 · Su COBRO, cada una con su asiento del 25/11: tarjeta (57200003) contra «Clientes varios» (43000504). El ingreso del banco (193,60, 26/11) ya está casado y no se toca.
--   3 · El ABONO de 24,20 a la 2026/1/2775 queda en BORRADOR: su línea de la posición 5, a cero. No se emite aquí: la serie 2 exige leer antes el último número en ERP10,
--       y eso lo hace la pantalla cuando una persona pulsa «Emitir».
-- El PDF de las dos lo hace solo el proceso de cada diez minutos (conta_facturas_sin_pdf), y con él pasan a ERP10. Por eso no se apuntan en conta_qbo_simplificada_emitida:
-- con fila ahí, ese proceso las salta.
--
-- PARA, sin tocar nada, si algo no es lo medido el 29/12.
--
-- autorizo: 20261230T0005_fhf4xd_qbo_simplificadas.sql (Julio, 29/12 23:28).
-- destruye: update en customer_invoice (solo las tres que crea esta tanda). No borra nada. Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: una factura emitida no se borra; se corrige con su rectificativa.

-- Los mismos cerrojos que toman la traída de ERP10, «Facturar el mes» y el proceso de cobros.
select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
select pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-11', 0));
select pg_advisory_xact_lock(hashtextextended('conta_qbo_emitir:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-12', 0));
select pg_advisory_xact_lock(hashtextextended('conta_gc_asientos:58e574ec-012a-4483-9f5b-3501cc023ba4:2026-11', 0));

do $$
declare
  v_q      constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_julio  constant uuid := 'e298629b-9d34-4d62-9a00-ff7c3fa29a1a';
  v_mov    constant uuid := '91912bd7-f579-4ed7-a9fe-868d92c057fe';
  v_2775   constant uuid := '32099d4c-8521-4963-9dbd-cd7f0ebeeb4a';
  v_quien  constant text := 'Claude (encargo de Julio, 29/12, simplificadas)';
  v_que    constant text := 'QBO · simplificadas del 25/11';
  v_dia    constant date := date '2026-11-25';
  v_hoy    constant date := (now() at time zone 'Europe/Madrid')::date;
  v_cuenta uuid; v_antes jsonb; v_party uuid; v_430 text; v_705 uuid; v_iva uuid; v_claves text[]; v_gc text; v_g jsonb; v_e jsonb; v_r jsonb; v_lin jsonb;
  v_id uuid; v_num text; v_entry uuid; v_con text; v_n int; v_x numeric; v_hechas uuid[] := '{}'; v_o public.customer_invoice;
begin
  if not exists (select 1 from public.company where id = v_q) then raise notice '%: sin la empresa de QBO (staging): no hace nada.', v_que; return; end if;
  if exists (select 1 from public.customer_invoice where company_id = v_q and created_by_name = v_quien) then raise notice '%: ya estaba hecho.', v_que; return; end if;
  if v_hoy < date '2026-12-29' or v_hoy > date '2026-12-31' then raise exception '%: hoy es %, y estas facturas son de 2026.', v_que, v_hoy using errcode = 'SF001'; end if;
  select account_id into v_cuenta from public.company where id = v_q;

  -- LA GUARDA ------------------------------------------------------------------------------------------------------------
  if not exists (select 1 from public.bank_movement b join public.bank_match m on m.movement_id = b.id and m.status = 'vivo' join public.journal_entry j on j.id = m.journal_entry_id
                  where b.id = v_mov and b.company_id = v_q and b.op_date = date '2026-11-26' and b.amount = 193.60 and b.status = 'casado' and j.series = 4 and j.number = 361 and j.status = 'validado') then
    raise exception '%: el ingreso de 193,60 o su asiento no están como se midieron.', v_que using errcode = 'SF002'; end if;
  -- La regla de oro: ese ingreso no tiene factura, ni su cobro apuntado en «Clientes varios».
  if exists (select 1 from public.conta_gc_cobro_factura f where f.company_id = v_q and f.gc_id like 'mov:' || v_mov || '%')
     or exists (select 1 from public.conta_qbo_simplificada_emitida s where s.company_id = v_q and (s.clave like 'mov:' || v_mov || '%' or s.clave like 'tpv:2026-11-25%'))
     or exists (select 1 from public.conta_banco_decision d where d.company_id = v_q and d.clave = 'mov:' || v_mov)
     or (select coalesce(sum(c.cent), 0) from public._conta_cobrado_sin_factura(v_q, date '2026-11-20') c where c.clave = 'tpvdia:' || v_mov) <> 19360 then
    raise exception '%: ese ingreso ya tiene algo decidido o facturado.', v_que using errcode = 'SF003'; end if;
  if (select string_agg(i.number_text || ' ' || i.issue_date, ', ' order by i.number) from public.customer_invoice i where i.company_id = v_q and i.series_code = 'S' and i.fiscal_year = 2026)
     is distinct from '2026/S/1 2026-11-30, 2026/S/2 2026-11-30, 2026/S/3 2026-11-30, 2026/S/4 2026-11-30'
     or (select c.last_number from public.customer_invoice_counter c where c.company_id = v_q and c.series_code = 'S' and c.fiscal_year = 2026) <> 4 then
    raise exception '%: la serie S no está como se midió.', v_que using errcode = 'SF004'; end if;
  v_party := public._conta_qbo_clientes_varios(v_q);
  select a.code into v_430 from public.company_account_link k join public.company_account a on a.id = k.company_account_id
   where k.company_id = v_q and k.entity = 'customer' and k.entity_id = v_party::text and k.role = 'principal';
  select id into v_705 from public.company_account where company_id = v_q and code = '70500000';
  select id into v_iva from public.tax_rate where is_system and code = 'iva_general' and rate = 21 limit 1;
  select coalesce(sum(l.debit - l.credit), 0) into v_x from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_q and j.status in ('validado', 'anulado') and a.code = v_430;
  if v_430 is distinct from '43000504' or v_705 is null or v_iva is null or v_x <> 0 then raise exception '%: «Clientes varios» o sus cuentas no están como se midieron.', v_que using errcode = 'SF005'; end if;
  select * into v_o from public.customer_invoice where id = v_2775 for update;
  if v_o.company_id is distinct from v_q or v_o.number_text <> '2026/1/2775' or v_o.status <> 'emitida' or v_o.total <> 333.09
     or exists (select 1 from public.customer_invoice z where z.corrects_id = v_2775)
     or not exists (select 1 from public.customer_invoice_line l where l.invoice_id = v_2775 and l.position = 5 and l.quantity = 1 and l.unit_price = 20 and l.tax_pct = 21) then
    raise exception '%: la factura que se abona no está como se midió.', v_que using errcode = 'SF006'; end if;

  v_antes := public._conta_cobro_como(v_julio, v_cuenta);

  -- 1 y 2 · LAS DOS SIMPLIFICADAS, CADA UNA CON SU COBRO --------------------------------------------------------------------
  v_claves := array['mov:' || v_mov, 'mov:' || v_mov || ':l2'];
  foreach v_gc in array v_claves loop
    v_g := public.conta_venta_guardar(v_q, null, jsonb_build_object('cliente_id', v_party, 'fecha', v_hoy, 'fecha_operacion', v_dia, 'serie', 'S'),
      jsonb_build_array(jsonb_build_object('concepto', 'Cita online, consultas', 'cantidad', 1, 'precio', 80, 'descuento', 0, 'tipo_id', v_iva, 'cuenta_id', v_705)), v_quien);
    v_id := (v_g ->> 'id')::uuid;
    -- Sin destinatario: no lleva los datos de «Clientes varios» (solo su 430).
    update public.customer_invoice set customer = '{}'::jsonb where id = v_id and status = 'borrador';
    if (v_g ->> 'total')::numeric <> 96.80 then raise exception '%: saldría por %.', v_que, v_g ->> 'total' using errcode = 'SF007'; end if;
    if coalesce((public.verifactu_comprobar(v_id) ->> 'va')::boolean, false) then raise exception '%: la empresa envía sus facturas a Verifactu. No se emite nada.', v_que using errcode = 'SF008'; end if;
    v_e := public.conta_venta_emitir(v_id, v_quien);
    select number_text into v_num from public.customer_invoice where id = v_id;
    v_con := format('Cobro de la factura %s (tarjeta del 25/11)', v_num);
    v_r := public._journal_entry_proponer(v_q,
      jsonb_build_object('fecha', v_dia, 'series', 3, 'concepto', v_con, 'source_type', 'manual', 'confianza', 'seguro', 'razones', '[]'::jsonb, 'party_id', v_party, 'porque', 'Se cobró con tarjeta y no se apuntó.'),
      jsonb_build_array(jsonb_build_object('cuenta', '57200003', 'debe', 96.80, 'haber', 0, 'concepto', v_con, 'comun', true),
                        jsonb_build_object('cuenta', v_430, 'debe', 0, 'haber', 96.80, 'concepto', v_con, 'comun', true, 'tercero_id', v_party)),
      '{}'::jsonb, v_quien, null);
    v_entry := (v_r ->> 'id')::uuid;
    perform public._journal_entry_validar(v_entry, v_quien);
    insert into public.customer_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, created_by, created_by_name, entry_id)
    values (v_cuenta, v_q, v_id, v_dia, 96.80, 'Tarjeta', 'cobro:' || v_gc, v_julio, v_quien, v_entry);
    insert into public.conta_gc_cobro_factura (company_id, account_id, gc_id, invoice_id) values (v_q, v_cuenta, v_gc, v_id);
    v_hechas := v_hechas || v_id;
  end loop;

  -- 3 · EL ABONO, EN BORRADOR -----------------------------------------------------------------------------------------------
  v_id := (public.conta_venta_corregir(v_2775, 'importes', 'Se retira una gestión laboral de octubre que no correspondía; su importe se devolvió el 11/11/2026', v_quien) ->> 'id')::uuid;
  select jsonb_agg(jsonb_build_object('concepto', l.concept, 'cantidad', l.quantity, 'precio', case when l.position = 5 then 0 else l.unit_price end, 'descuento', l.discount_pct,
           'tipo_id', l.tax_rate_id, 'cuenta_id', l.revenue_account_id, 'retencion_id', l.withholding_rate_id) order by l.position)
    into v_lin from public.customer_invoice_line l where l.invoice_id = v_2775;
  v_g := public.conta_venta_guardar(v_q, v_id, jsonb_build_object('cliente_id', v_o.party_id, 'fecha', v_hoy, 'correo', v_o.email_to, 'forma_cobro_id', v_o.payment_method_id, 'local_id', v_o.location_id,
    'retencion_id', v_o.withholding_rate_id), v_lin, v_quien);
  if (v_g ->> 'total')::numeric <> -24.20 then raise exception '%: el abono saldría por %.', v_que, v_g ->> 'total' using errcode = 'SF009'; end if;
  perform public._conta_cobro_dejar(v_antes);

  -- LO QUE HA SALIDO -------------------------------------------------------------------------------------------------------
  select count(*) into v_n from public.customer_invoice i join public.journal_entry j on j.id = i.entry_id and j.status = 'validado'
   where i.id = any (v_hechas) and i.status = 'emitida' and i.number_text in ('2026/S/5', '2026/S/6') and i.total = 96.80 and i.base = 80 and i.tax = 16.80 and i.sent_at is null and i.operation_date = v_dia;
  if v_n <> 2 then raise exception '%: han salido bien % de 2.', v_que, v_n using errcode = 'SF010'; end if;
  if not exists (select 1 from public.customer_invoice where id = v_id and status = 'borrador' and doc_type = 'rectificativa' and number is null and total = -24.20) then
    raise exception '%: el abono no ha quedado en borrador.', v_que using errcode = 'SF011'; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_x from public.journal_line l join public.journal_entry j on j.id = l.entry_id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_q and j.status in ('validado', 'anulado') and a.code = v_430;
  if v_x <> 0 or exists (select 1 from public._conta_cobrado_sin_factura(v_q, date '2026-11-20') c where c.clave = 'tpvdia:' || v_mov) then
    raise exception '%: «Clientes varios» queda en % o el ingreso sigue sin factura.', v_que, v_x using errcode = 'SF012'; end if;
  raise notice '%: 2 facturas de 96,80 emitidas y cobradas; el abono de 24,20, en borrador.', v_que;
end $$;
