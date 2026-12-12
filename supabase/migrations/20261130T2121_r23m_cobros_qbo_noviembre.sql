-- supabase/migrations/20261130T2121_r23m_cobros_qbo_noviembre.sql
--
-- R23m · Tanda 2 · Las respuestas de QBO y las decisiones de Julio del 30/11 sobre los cobros de noviembre que quedaban,
-- con las piezas de la 2120 (un cobro, varias líneas; el suplido recibido; los pagos a cuenta). Cambio de datos sobre lo
-- que existe: SOLO con «autorizo». No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
--   1 · Un cobro, varias líneas (conta_banco_decision + conta_banco_decision_linea):
--         730,00 € (24/11) → 968: reconstrucción contable 484,00 (0039) + gestoría 242,00 (00001), recibos devueltos del
--           04/11, + recargo 2 × 2,00 (0018; 4,00 € no da ninguna base al 21 %, y son 2,00 € por recibo). Sustituye la
--           decisión del 28/11 (cliente 1024, que no existe), guardada entera en «antes».
--         338,80 € (16/11) → 54: gestoría 121,00 (00001) + tarifa única hasta 10 empleados 193,60 (0008) + Contasimple
--           24,20 (0016, serie 3), recibos devueltos del 04/11.
--         393,10 € (12/11) → 194: septiembre otra vez (su 1/2332 está anulada por la 2/32), octubre y noviembre, gestoría
--           (00001) y laboral (0008) de cada mes, + recargo de 9 recibos devueltos × 2,00 = 18,00 (0018).
--   2 · Pagos a cuenta (conta_banco_decision_parte):
--         533,11 € (25/11) → 1006: 351,61 a cuenta de la 1/2515 y 181,50 su mensualidad de octubre (00001).
--         100,00 € (01/11) → 645: a cuenta de la 1/2275 (121,00): le quedan 21,00.
--   3 · El suplido recibido de 1.000,00 € con tarjeta del 05/11 (en la factura de noviembre de 1266): no se factura
--       («No se factura · suplido recibido»). Va a la 555 nueva «Suplidos Enosis Team Work SL» (sociedad en constitución),
--       con su asiento PROPUESTO banco (572 del abono del 06/11) → 555, para validarlo.
--   4 · El cliente de GoCardless CU01K9K6J6H4XA, a la ficha 725 (mismo correo que su cliente de Cegid): sus dos cobros
--       del 04/11 (84,70 cuota y 78,65 renta, con su concepto 0017 ya elegido) se le facturan en noviembre.
--   5 · Esos cobros salen de «Pendientes» (resueltos en noviembre).
-- Guarda, antes de escribir nada: cada cobro, su importe y su decisión como se midieron el 30/11; cada línea suma su
-- cobro; cada factura de Cegid, con su cliente y su total; cada cliente, con su ficha; la línea de 1.000,00 €, viva y sin
-- corrección. Si algo no es así, PARA sin tocar nada.
-- La relación del mes sigue cuadrando al céntimo: lo cobrado no cambia.
-- Para crear la 555 y proponer su asiento hace falta un administrador: la tanda actúa como el primero de QBO, solo en
-- esta transacción. Sin la empresa de QBO (staging), no hace nada. Sin NIF ni nombres de personas (T11). Nada en el
-- camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2121_r23m_cobros_qbo_noviembre.down.sql

do $respuestas$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (30/11, R23m)';
  v_tanda constant text := '20261130T2121_r23m_cobros_qbo_noviembre';
  v_tpv   constant text := 'tpv:2026-11-05T08:37:18Z|1000.00';
  v_gc    constant text := 'CU01K9K6J6H4XA';
  v_725   constant uuid := '7ea5b89a-924c-4c3a-9426-99a4e606f278';
  r record; v_n bigint; v_admin uuid; v_claims text; v_activa text; v_cta uuid; v_code text; v_asiento uuid; v_antes jsonb;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'R23m · 2121: sin la empresa de QBO, nada que hacer.';
    return;
  end if;
  if to_regclass('public.conta_banco_decision_linea') is null then raise exception 'R23m · 2121: falta la 2120 delante: PARA.'; end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  for r in select * from (values
      ('mov:f813b716-33c5-482d-b48a-faca4487b379', 73000, true), ('mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 33880, false),
      ('mov:18cc8780-5a26-4d97-af0b-894098c74d70', 39310, false), ('mov:252212aa-bc34-46d6-9f9f-be5cf96ec90b', 53311, false),
      ('mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', 10000, false)) x(clave, cent, con_decision) loop
    if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and 'mov:' || b.movement_id = r.clave and round(b.importe * 100) = r.cent and b.mes = date '2026-11-01') then
      raise exception 'R23m · 2121: el cobro % de % céntimos no está en noviembre como se midió el 30/11: PARA.', r.clave, r.cent;
    end if;
    if r.con_decision then
      if not exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = r.clave and decision = 'facturar' and cliente = 1024 and concepto = '00001') then
        raise exception 'R23m · 2121: la decisión del cobro % ya no es la del 28/11 (cliente 1024): no se pisa. PARA.', r.clave;
      end if;
    elsif exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = r.clave) then
      raise exception 'R23m · 2121: el cobro % ya tiene una decisión: no se pisa. PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = r.clave or gc_cobro_id like r.clave || '%') and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'R23m · 2121: el cobro % ya tiene una línea mandada: PARA.', r.clave;
    end if;
    if not exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = r.clave and deshecho_at is null and resuelto_at is null) then
      raise exception 'R23m · 2121: el cobro % ya no está en Pendientes: PARA.', r.clave;
    end if;
  end loop;
  for r in select * from (values (968), (54), (194), (1006), (1266), (725)) x(codigo) loop
    if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = r.codigo) or not exists (select 1 from public.conta_cegid_cliente where company_id = v_e and codigo = r.codigo) then
      raise exception 'R23m · 2121: el cliente % no tiene ficha en Sumied o no está en Cegid: PARA.', r.codigo;
    end if;
  end loop;
  for r in select * from (values ('1/2515', 1006, 135161), ('1/2275', 645, 12100)) x(factura, cliente, total) loop
    if not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie || '/' || f.codigo = r.factura and f.cliente = r.cliente and round(f.total * 100) = r.total) then
      raise exception 'R23m · 2121: la factura % de Cegid no es del cliente % por % céntimos: PARA.', r.factura, r.cliente, r.total;
    end if;
  end loop;
  if not exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and mes = '2026-11' and gc_cobro_id = v_tpv and cliente = 1266 and serie = '1' and estado = 'mandada' and round(total * 100) = 100000) then
    raise exception 'R23m · 2121: la línea de 1.000,00 € con tarjeta del 05/11 ya no está mandada a 1266: PARA.';
  end if;
  if exists (select 1 from public.conta_factura_correccion where company_id = v_e and mes = date '2026-11-01' and clave = v_tpv and deshecho_at is null) then
    raise exception 'R23m · 2121: la línea de 1.000,00 € ya tiene una corrección: no se pisa. PARA.';
  end if;
  if not exists (select 1 from public.conta_gc_cliente where company_id = v_e and gc_id = v_gc and party_id is null)
     or exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = v_725 and gc_cliente_id is not null)
     or exists (select 1 from public.conta_gestoria_decision where company_id = v_e and gc_cliente_id = v_gc and tipo = 'enlace') then
    raise exception 'R23m · 2121: el cliente de GoCardless % o la ficha 725 ya no están como se midieron el 30/11: PARA.', v_gc;
  end if;
  if exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave in ('gc:PM01XYP11R4M1T7ANT4WW2CPFGXZ', 'gc:PM01XYC330ZR0EDJR0J58B92GYAD')
               and (deshecho_at is not null or resuelto_at is not null)) then
    raise exception 'R23m · 2121: los cobros de GoCardless de la 725 ya no están en Pendientes: PARA.';
  end if;

  -- 1 y 2 · Las decisiones, sus líneas y sus partes.
  select to_jsonb(d) - 'company_id' - 'account_id' - 'clave' into v_antes from public.conta_banco_decision d where d.company_id = v_e and d.clave = 'mov:f813b716-33c5-482d-b48a-faca4487b379';
  delete from public.conta_banco_decision where company_id = v_e and clave = 'mov:f813b716-33c5-482d-b48a-faca4487b379';
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes)
  select v_e, v_acc, x.clave, x.decision, x.concepto, x.cliente, x.texto, x.factura, v_quien,
         jsonb_build_object('tanda', v_tanda) || case when x.clave = 'mov:f813b716-33c5-482d-b48a-faca4487b379' then jsonb_build_object('decision', v_antes) else '{}'::jsonb end
    from (values
      ('mov:f813b716-33c5-482d-b48a-faca4487b379', 'facturar', '0039',  968, null, null),
      ('mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 'facturar', '00001',  54, null, null),
      ('mov:18cc8780-5a26-4d97-af0b-894098c74d70', 'facturar', '00001', 194, null, null),
      ('mov:252212aa-bc34-46d6-9f9f-be5cf96ec90b', 'facturar', '00001', 1006, 'Mensualidad de gestoría octubre 2026', null),
      ('mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', 'paga_factura', null, 645, null, '1/2275')) x(clave, decision, concepto, cliente, texto, factura);
  insert into public.conta_banco_decision_linea (company_id, clave, n, concepto, texto, cent, account_id, quien)
  select v_e, x.clave, x.n, x.concepto, x.texto, x.cent, v_acc, v_quien from (values
      ('mov:f813b716-33c5-482d-b48a-faca4487b379', 1, '0039',  'Reconstrucción contable (5 cuotas) · recibo devuelto el 04/11/2026', 48400),
      ('mov:f813b716-33c5-482d-b48a-faca4487b379', 2, '00001', 'Gestoría mensual · recibo devuelto el 04/11/2026', 24200),
      ('mov:f813b716-33c5-482d-b48a-faca4487b379', 3, '0018',  'Recargo por cobro devuelto · recibo de reconstrucción contable', 200),
      ('mov:f813b716-33c5-482d-b48a-faca4487b379', 4, '0018',  'Recargo por cobro devuelto · recibo de gestoría mensual', 200),
      ('mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 1, '00001', 'Gestoría mensual · recibo devuelto el 04/11/2026', 12100),
      ('mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 2, '0008',  'Tarifa única hasta 10 empleados · recibo devuelto el 04/11/2026', 19360),
      ('mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 3, '0016',  'Contasimple · recibo devuelto el 04/11/2026', 2420),
      ('mov:18cc8780-5a26-4d97-af0b-894098c74d70', 1, '00001', 'Gestoría mensual · septiembre 2026 (recibos devueltos)', 8470),
      ('mov:18cc8780-5a26-4d97-af0b-894098c74d70', 2, '0008',  'Gestión laboral · septiembre 2026 · 3 trabajadores (recibos devueltos)', 7260),
      ('mov:18cc8780-5a26-4d97-af0b-894098c74d70', 3, '00001', 'Gestoría mensual · octubre 2026 (recibos devueltos)', 8470),
      ('mov:18cc8780-5a26-4d97-af0b-894098c74d70', 4, '0008',  'Gestión laboral · octubre 2026 · 2 trabajadores (recibos devueltos)', 4840),
      ('mov:18cc8780-5a26-4d97-af0b-894098c74d70', 5, '00001', 'Gestoría mensual · noviembre 2026 (recibos devueltos el 04/11/2026)', 8470),
      ('mov:18cc8780-5a26-4d97-af0b-894098c74d70', 6, '0018',  'Recargo por cobro devuelto · 9 recibos de septiembre y octubre (2,00 € cada uno)', 1800)
    ) x(clave, n, concepto, texto, cent);
  insert into public.conta_banco_decision_parte (company_id, clave, factura, cent, account_id, quien) values
    (v_e, 'mov:252212aa-bc34-46d6-9f9f-be5cf96ec90b', '1/2515', 35161, v_acc, v_quien),
    (v_e, 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', '1/2275', 10000, v_acc, v_quien);
  -- Cada cobro de varias líneas suma lo cobrado al céntimo.
  for r in select l.clave, sum(l.cent) s, (select round(b.importe * 100)::bigint from public.conta_banco_cobro b where b.company_id = v_e and 'mov:' || b.movement_id = l.clave) t
             from public.conta_banco_decision_linea l where l.company_id = v_e and l.quien = v_quien group by l.clave loop
    if r.s <> r.t then raise exception 'R23m · 2121: las líneas de % suman % y el cobro es de % céntimos: PARA.', r.clave, r.s, r.t; end if;
  end loop;

  -- 3 · El suplido recibido de 1.000,00 €: la 555, su asiento propuesto y «No se factura».
  select user_id into v_admin from public.user_profiles where account_id = v_acc and active and role = 'admin' order by created_at limit 1;
  if v_admin is null then raise exception 'R23m · 2121: QBO no tiene un administrador activo: PARA.'; end if;
  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_admin::text || ':' || v_acc::text, true);
  v_cta := public._conta_qbo_cuenta_555(v_e, 'Enosis Team Work SL', null, true, v_quien);
  select code into v_code from public.company_account where id = v_cta;
  v_asiento := public._conta_qbo_suplido_asiento(v_e, v_tpv, 100000, v_cta, 'Enosis Team Work SL', v_quien);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);
  insert into public.conta_factura_correccion (account_id, company_id, mes, cliente, serie, clave, tipo, datos, quien, quien_id)
  values (v_acc, v_e, date '2026-11-01', 1266, '1', v_tpv, 'no_se_factura',
          jsonb_build_object('motivo', 'suplido_recibido', 'titular', 'Enosis Team Work SL', 'cuenta_id', v_cta, 'cuenta', v_code, 'asiento_id', v_asiento, 'tanda', v_tanda),
          v_quien, null);

  -- 4 · El cliente de GoCardless, a la ficha 725 (como «Es esta» y la R23j): su decisión, el enlace por una persona y los
  --     dos enlaces. Lo de antes, entero, en conta_gc_enlace.antes.
  insert into public.conta_gestoria_decision (account_id, company_id, tipo, party_id, gc_cliente_id, porque, frase, quien, quien_name)
  values (v_acc, v_e, 'enlace', v_725, v_gc, 'Decisión de Julio del 30/11: mismo correo que su cliente de Cegid (725).',
          'Enlazado: el cliente de GoCardless es la ficha 725. Desde ahora sus cobros salen en su ficha.', null, v_quien);
  update public.conta_gc_enlace set party_id = v_725, por = 'persona', estado = 'atado', candidatas = '{}', porque = v_quien || ': es la ficha 725.',
         quien = null, quien_name = v_quien, decidido_at = now(), updated_at = now(),
         antes = jsonb_build_object('tanda', v_tanda, 'enlace', (select to_jsonb(e) - 'antes' from public.conta_gc_enlace e where e.company_id = v_e and e.gc_cliente_id = v_gc),
                                    'antes_de_antes', (select e.antes from public.conta_gc_enlace e where e.company_id = v_e and e.gc_cliente_id = v_gc),
                                    'gc_cliente', (select jsonb_build_object('party_id', g.party_id, 'casado_por', g.casado_por) from public.conta_gc_cliente g where g.company_id = v_e and g.gc_id = v_gc),
                                    'cobro_cliente', (select to_jsonb(c) from public.conta_cobro_cliente c where c.company_id = v_e and c.party_id = v_725))
   where company_id = v_e and gc_cliente_id = v_gc;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'R23m · 2121: el enlace del cliente de GoCardless % no está: PARA.', v_gc; end if;
  update public.conta_gc_cliente set party_id = v_725, casado_por = 'persona' where company_id = v_e and gc_id = v_gc;
  update public.conta_cobro_cliente set gc_cliente_id = v_gc, gc_casado_por = 'persona', forma_cobro = coalesce(forma_cobro, 'gocardless'), updated_at = now(), updated_by_name = v_quien
   where company_id = v_e and party_id = v_725;

  -- 5 · Fuera de Pendientes.
  update public.conta_factura_pendiente p set resuelto_por = v_quien, resuelto_por_id = null, resuelto_at = now(), resuelto_mes = date '2026-11-01'
   where p.company_id = v_e and p.deshecho_at is null and p.resuelto_at is null and p.clave in (
     'mov:f813b716-33c5-482d-b48a-faca4487b379', 'mov:1d892b74-cfa9-4fea-b8f1-6174d9c6c99b', 'mov:18cc8780-5a26-4d97-af0b-894098c74d70',
     'mov:252212aa-bc34-46d6-9f9f-be5cf96ec90b', 'mov:20e6a7d0-c2ab-43ed-adb1-89ce04c5948f', 'gc:PM01XYP11R4M1T7ANT4WW2CPFGXZ', 'gc:PM01XYC330ZR0EDJR0J58B92GYAD');
  get diagnostics v_n = row_count;
  if v_n <> 7 then raise exception 'R23m · 2121: salen de Pendientes % de 7: PARA.', v_n; end if;
  raise notice 'R23m · 2121: 5 decisiones (3 de varias líneas, 2 con pago a cuenta), el suplido de 1.000,00 € a la % con su asiento propuesto, la 725 con su GoCardless y 7 fuera de Pendientes.', v_code;
end $respuestas$;
