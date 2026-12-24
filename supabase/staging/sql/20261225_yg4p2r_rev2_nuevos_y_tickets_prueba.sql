-- supabase/staging/sql/20261225_yg4p2r_rev2_nuevos_y_tickets_prueba.sql
--
-- REV2 · La de un proveedor nuevo se guarda sola con el grupo que más se le parece, y el ticket sin el N.I.F. del cliente entra con su I.V.A. al gasto: ni el 303 ni el 390 lo
-- deducen, y los libros y el 130 lo suman. A una persona: retención, bien de inversión, la de otro, la dudosa y la de quien no se deduce todo. Todo inventado, en ROLLBACK.
-- sin usuario: son funciones solo del servicio (las llama el cron); las que llama la app se prueban con la sesión de un administrador inventado en los claims.
begin;
set local statement_timeout = '120s';
do $$ begin
  if to_regprocedure('public._conta_iva_al_gasto(uuid)') is null or strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'REV2') = 0
     or strpos(pg_get_functiondef('public._conta_recibida_ue(uuid)'::regprocedure), 'REV2') = 0 then raise exception 'REV2 · 0: falta la 20261225T0030 delante.'; end if;
end $$;

create function pg_temp.leida(p_nif text, p_nombre text, p_prov text) returns jsonb language sql as $f$
  select jsonb_build_object('confianza', 'seguro', 'factura', jsonb_build_object('proveedor', jsonb_build_object('nif', p_prov), 'destinatario', jsonb_strip_nulls(jsonb_build_object('nif', p_nif, 'nombre', p_nombre)))) $f$;
-- Una recibida leída, con su tramo al 21 %.
create function pg_temp.recibida(p_acc uuid, p_emp uuid, p_prov uuid, p_num text, p_dia date, p_base numeric, p_leida jsonb, p_iva boolean default true) returns uuid language plpgsql as $f$
declare f uuid := gen_random_uuid(); q numeric := case when p_iva then round(p_base * 0.21, 2) else 0 end; begin
  insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, reading_confidence, reading)
  values (f, p_acc, p_emp, p_prov, 'invoice', p_num, p_dia, 'en_revision', 'ocr', p_base, q, p_base + q, 'seguro', p_leida);
  insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, import_position) values (p_acc, f, case when p_iva then 21 else 0 end, p_base, q, 1);
  set constraints all immediate; set constraints all deferred;   -- la de la UE se autoliquida al acabar
  return f;
end $f$;

do $$
declare
  a uuid := gen_random_uuid(); c uuid := gen_random_uuid(); otra uuid := gen_random_uuid(); adm uuid := gen_random_uuid(); act uuid := gen_random_uuid(); act2 uuid := gen_random_uuid();
  luz uuid := gen_random_uuid(); bar uuid := gen_random_uuid(); raro uuid := gen_random_uuid(); ue uuid := gen_random_uuid(); bien uuid := gen_random_uuid(); cons uuid := gen_random_uuid();
  o uuid; f uuid; t uuid; u uuid; n uuid; w uuid; k int; r jsonb; x record; v public.supplier_invoice; s text; m0 jsonb; m1 jsonb;
  suya constant jsonb := pg_temp.leida('B00000001', 'INVENTADA PRUEBA', 'A99999998');
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130)
  values ('gastos', '01', 'CONSUMOS', '01', '02'), ('gastos', '15', 'SUMINISTROS', '15', '02'), ('gastos', '18', 'OTROS SERVICIOS', '18', '02'), ('gastos', '19', 'IVA SOPORTADO', '19', '02'),
         ('gastos', '27', 'OTROS GASTOS', '27', '02'), ('gastos', '29', 'BIENES', '29', '02') on conflict do nothing;  -- en local no están
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'rev2-' || left(a::text, 8));
  insert into auth.users (id, email) values (adm, 'rev2-' || left(adm::text, 8) || '@prueba.invalid');
  insert into public.user_profiles (user_id, account_id, role, active, display_name) values (adm, a, 'admin', true, 'Prueba REV2');
  insert into public.company (id, account_id, legal_name, trade_name, tax_id) values (c, a, 'Inventada Prueba Rev', null, 'B00000001'), (otra, a, 'Ajena Distinta', null, 'B00000002');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (c, a, 'directa_simplificada'), (otra, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, started_on) values (act, a, c, 'professional', 'ACTIVIDAD DE PRUEBA', true, '2020-01-01');
  insert into public.supplier (id, account_id, name, tax_id) values (luz, a, 'Luz Inventada SA', 'A99999998'), (bar, a, 'Bar Inventado SL', 'B99999995'), (raro, a, 'Nuevo Inventado SL', 'B99999994'),
    (bien, a, 'Maquinas Inventadas SL', 'B99999993'), (cons, a, 'Consumos Inventados SL', 'B99999992');
  insert into public.supplier (id, account_id, name, tax_id, tax_id_type, country_code) values (ue, a, 'Nube Inventada Sarl', 'LU99999999', 'vat_eu', 'LU');
  -- Seis clientes con la luz en la 15 y dos con las máquinas en la 29 (un bien).
  for k in 1..6 loop
    o := gen_random_uuid();
    insert into public.company (id, account_id, legal_name, tax_id) values (o, a, 'Inventada Vecina ' || k, 'B0000001' || k);
    f := pg_temp.recibida(a, o, luz, 'LUZ-70' || k, '2026-11-20', 30, null);
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, o, 'recibida', f, '15', 1);
    if k <= 2 then
      f := pg_temp.recibida(a, o, bien, 'MAQ-70' || k, '2026-11-20', 900, null);
      insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, grupo, numero) values (a, o, 'recibida', f, '29', 2);
    end if;
  end loop;

  -- 1 · El grupo de la primera: el de los demás; si no, el que más usa el cliente; si no tiene compras, el 27.
  n := pg_temp.recibida(a, c, luz, 'LUZ-801', '2026-12-05', 40, suya);
  r := public._conta_estimacion_recibida_segura(n);
  if not (r ->> 'segura')::boolean or r ->> 'grupo' <> '15' or (r ->> 'ticket')::boolean or r ->> 'porque' !~ '6 de 6 clientes' or (r ->> 'actividad')::uuid <> act then raise exception 'REV2 · 1: la luz da %', r; end if;
  w := pg_temp.recibida(a, c, raro, 'N-1', '2026-12-06', 50, pg_temp.leida('B00000001', 'INVENTADA PRUEBA', 'B99999994'));
  r := public._conta_estimacion_recibida_segura(w);
  if not (r ->> 'segura')::boolean or r ->> 'grupo' <> '27' then raise exception 'REV2 · 1: sin compras da %', r; end if;
  f := pg_temp.recibida(a, c, cons, 'C-1', '2026-10-20', 77, null); update public.supplier_invoice set status = 'aprobada' where id = f;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero) values (a, c, 'recibida', f, act, '01', 1);
  r := public._conta_estimacion_recibida_segura(w);
  if r ->> 'grupo' <> '01' or r ->> 'porque' !~ 'es una estimación' then raise exception 'REV2 · 1: el del cliente da %', r; end if;
  -- … repartido entre los demás (3 y 3), no vale: el del cliente.
  update public.conta_estimacion_grupo g set grupo = '18' from public.supplier_invoice i where i.id = g.documento_id and i.supplier_id = luz and right(i.invoice_number, 1) in ('1', '2', '3');
  if public._conta_estimacion_recibida_segura(n) ->> 'grupo' <> '01' then raise exception 'REV2 · 1: con 3 de 6 manda el voto'; end if;
  update public.conta_estimacion_grupo g set grupo = '15' from public.supplier_invoice i where i.id = g.documento_id and i.supplier_id = luz;

  -- 2 · A una persona: lo que puede ser un bien, la retención, la prorrata y el recargo.
  t := pg_temp.recibida(a, c, bien, 'MAQ-1', '2026-12-07', 900, pg_temp.leida('B00000001', 'INVENTADA PRUEBA', 'B99999993'));
  if coalesce(public._conta_estimacion_recibida_segura(t) ->> 'motivo', '') !~ 'bien de inversión' then raise exception 'REV2 · 2: un bien se guardaría solo: %', public._conta_estimacion_recibida_segura(t); end if;
  update public.supplier_invoice set tax_base_total = 301, tax_total = 63.21, grand_total = 364.21 where id = w;
  if coalesce(public._conta_estimacion_recibida_segura(w) ->> 'motivo', '') !~ 'bien de inversión' then raise exception 'REV2 · 2: más de 300 € sin mayoría se guardaría sola'; end if;
  update public.supplier_invoice set tax_base_total = 50, tax_total = 10.5, withholding_amount = 7.5, withholding_rate_id = (select q.id from public.withholding_rate q order by q.id limit 1), grand_total = 53 where id = w;
  if coalesce(public._conta_estimacion_recibida_segura(w) ->> 'motivo', '') !~ 'lleva retención' then raise exception 'REV2 · 2: con retención se guardaría sola'; end if;
  update public.supplier_invoice set withholding_amount = null, withholding_rate_id = null, grand_total = 60.5 where id = w;
  update public.company_tax_profile set vat_prorata = true, vat_prorata_pct = 50 where company_id = c;
  if coalesce(public._conta_estimacion_recibida_segura(w) ->> 'motivo', '') !~ 'no se deduce todo' then raise exception 'REV2 · 2: con prorrata se guardaría sola'; end if;
  update public.company_tax_profile set vat_prorata = false, vat_prorata_pct = null, vat_surcharge = true where company_id = c;
  if coalesce(public._conta_estimacion_recibida_segura(w) ->> 'motivo', '') !~ 'no se deduce todo' then raise exception 'REV2 · 2: con recargo se guardaría sola'; end if;
  update public.company_tax_profile set vat_surcharge = false where company_id = c;

  -- 3 · A nombre de quién va.
  for x in select * from (values
      ('su N.I.F.', 'B00000001', null, true, 'suya'), ('sin nada y con IVA', null, null, true, 'ticket'), ('su nombre y con IVA', null, 'PRUEBA REV, Inventada', true, 'ticket'), ('el nombre de otro', null, 'PERSONA CUALQUIERA', true, 'otro'),
      ('una palabra suelta en común', null, 'PRUEBA CUALQUIERA', true, 'otro'), ('sin nada y sin IVA', null, null, false, 'dudosa'), ('su nombre y sin IVA', null, 'Inventada Prueba', false, 'suya'),
      ('otro N.I.F. y otro nombre', 'B77777777', 'PERSONA CUALQUIERA', true, 'otro'), ('otro N.I.F. y su nombre entero', 'B77777777', 'Inventada Prueba Rev', true, 'suya'),
      ('el N.I.F. de otra de la cuenta', 'B00000002', 'Inventada Prueba Rev', true, 'otro')) q(que, nif, nombre, iva, sale) loop
    update public.supplier_invoice set reading = pg_temp.leida(x.nif, x.nombre, 'B99999994'), tax_total = case when x.iva then 10.5 else 0 end where id = w;
    update public.supplier_invoice_tax set vat_pct = case when x.iva then 21 else 0 end, vat_amount = case when x.iva then 10.5 else 0 end where supplier_invoice_id = w;
    if public._conta_recibida_para_quien(w) <> x.sale then raise exception 'REV2 · 3: con % da %', x.que, public._conta_recibida_para_quien(w); end if;
    if x.sale in ('otro', 'dudosa') and (public._conta_estimacion_recibida_segura(w) ->> 'segura')::boolean then raise exception 'REV2 · 3: con % se guardaría sola', x.que; end if;
  end loop;
  -- … lo que contestó una persona manda.
  update public.supplier_invoice set reading = pg_temp.leida(null, null, 'B99999994'), tax_total = 10.5, recipient_answer = 'deduce' where id = w;
  update public.supplier_invoice_tax set vat_pct = 21, vat_amount = 10.5 where supplier_invoice_id = w;
  r := public._conta_estimacion_recibida_segura(w);
  if not (r ->> 'segura')::boolean or (r ->> 'ticket')::boolean then raise exception 'REV2 · 3: dijo que se deduce y da %', r; end if;
  update public.supplier_invoice set recipient_answer = 'no_deduce' where id = w;
  if (public._conta_estimacion_recibida_segura(w) ->> 'segura')::boolean then raise exception 'REV2 · 3: dijo que no se deduce y se guardaría sola'; end if;
  update public.supplier_invoice set recipient_answer = null where id = w;

  -- 4 · El ticket de la UE: autoliquidado al entrar; al guardarlo vuelve a los importes de su papel. Sin IVA en el papel, sigue autoliquidada.
  u := pg_temp.recibida(a, c, ue, 'UE-1', '2026-12-08', 20, pg_temp.leida(null, null, 'LU99999999'));
  select * into v from public.supplier_invoice where id = u;
  if v.vat_operation is distinct from 'intra_servicios' or v.tax_base_total <> 24.2 then raise exception 'REV2 · 4: la de la UE no se ha autoliquidado (% %)', v.vat_operation, v.tax_base_total; end if;
  t := pg_temp.recibida(a, c, ue, 'UE-2', '2026-12-09', 33, pg_temp.leida('B00000001', 'INVENTADA PRUEBA', 'LU99999999'), false);
  r := public._conta_estimacion_recibida_segura(u);
  if not (r ->> 'segura')::boolean or not (r ->> 'ticket')::boolean or r ->> 'porque' !~ 'su IVA va al gasto' then raise exception 'REV2 · 4: el ticket de la UE da %', r; end if;
  r := public._conta_estimacion_recibida_segura(t);
  if not (r ->> 'segura')::boolean or (r ->> 'ticket')::boolean then raise exception 'REV2 · 4: la corriente de la UE da %', r; end if;

  -- 5 · La pasada: la luz (deduce), el ticket interior y el de la UE (al gasto) y la corriente de la UE (autoliquidada). El bien, no.
  insert into public.company_purchase_setting (company_id, account_id, receives_goods, post_safe_invoices) values (c, a, false, true) on conflict (company_id) do update set post_safe_invoices = true;
  m0 := public.conta_impuesto_303_desde_libro(c, 2026, '4T') -> 'casillas';
  r := public._conta_estimacion_recibidas_solas(c);
  if (r ->> 'guardadas')::int <> 4 then raise exception 'REV2 · 5: la pasada da %', r; end if;
  select string_agg(concat_ws('|', i.invoice_number, i.status, i.tax_base_total::numeric(14,2), i.tax_total::numeric(14,2), coalesce(i.vat_operation, '-'), coalesce(i.vat_non_deductible_reason, '-')), ';' order by i.invoice_number)
    into s from public.supplier_invoice i where i.id in (n, w, u, t);
  if s is distinct from 'LUZ-801|aprobada|40.00|8.40|-|-;N-1|aprobada|50.00|10.50|-|ticket_sin_nif;UE-1|aprobada|20.00|4.20|-|ticket_sin_nif;UE-2|aprobada|33.00|6.93|intra_servicios|-' then raise exception 'REV2 · 5: quedan %', s; end if;
  if (select string_agg(concat_ws('|', z.vat_pct::int, z.base::numeric(14,2), z.vat_amount::numeric(14,2)), ';') from public.supplier_invoice_tax z where z.supplier_invoice_id = u) is distinct from '21|20.00|4.20'
     or exists (select 1 from public.conta_recibida_ue q where q.invoice_id = u) then raise exception 'REV2 · 5: el ticket de la UE no vuelve a su papel'; end if;
  if (select count(*) from public.supplier_invoice_change h where h.supplier_invoice_id in (w, u) and h.cambios @> '[{"campo":"iva_no_deducible","ahora":{"motivo":"ticket_sin_nif"}}]') <> 2 then raise exception 'REV2 · 5: no queda en su historial'; end if;
  if (public._conta_estimacion_recibidas_solas(c) ->> 'guardadas')::int <> 0 then raise exception 'REV2 · 5: la segunda pasada guarda otra vez'; end if;

  -- 6 · El 303 solo deduce la luz (y la autoliquidada, que también declara); el 390, igual; los libros suman el IVA de los tickets.
  select string_agg(ap.number || '|' || coalesce(ap.deduction_reason, '-') || '|' || ap.deductible_amount::numeric(14,2), ';' order by ap.number) into s
    from public.conta_impuesto_303_apuntes(c, 2026, '4T') ap where ap.source_id in (n, w, u, t);
  if s is distinct from 'LUZ-801|-|8.40;N-1|iva_al_gasto|0.00;UE-1|iva_al_gasto|0.00;UE-2|-|6.93' then raise exception 'REV2 · 6: los apuntes del 303: %', s; end if;
  m1 := public.conta_impuesto_303_desde_libro(c, 2026, '4T') -> 'casillas';
  if coalesce((m1 ->> '29')::numeric, 0) - coalesce((m0 ->> '29')::numeric, 0) <> 8.4 or coalesce((m1 ->> '11')::numeric, 0) - coalesce((m0 ->> '11')::numeric, 0) <> 6.93
     or coalesce((m1 ->> '37')::numeric, 0) - coalesce((m0 ->> '37')::numeric, 0) <> 6.93 then raise exception 'REV2 · 6: el 303 pasa de % a %', m0, m1; end if;
  if (select round(coalesce(sum(l.ded), 0), 2) from public._conta_390_lineas(c, 2026, null, false, null) l where l.doc in (w, u)) <> 0 then raise exception 'REV2 · 6: el 390 deduce un ticket'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  select string_agg(i.invoice_number || '|' || g.gasto::numeric(14,2) || '|' || q.iva_gasto::numeric(14,2), ';' order by i.invoice_number) into s
    from public.conta_estimacion_gasto_erp10(c) g join public.conta_estimacion_iva_al_gasto_erp10(c) q on q.documento_id = g.documento_id join public.supplier_invoice i on i.id = g.documento_id;
  if s is distinct from 'N-1|60.50|10.50;UE-1|24.20|4.20' then raise exception 'REV2 · 6: lo que leen los libros: %', s; end if;

  -- 7 · Deshacer lo devuelve a revisar y no vuelve solo; quitarle la marca lo vuelve a autoliquidar.
  perform public.conta_apuntada_sola_deshacer(u, 'Prueba REV2');
  if (select status from public.supplier_invoice where id = u) <> 'en_revision' or exists (select 1 from public.conta_estimacion_grupo where documento_id = u) then raise exception 'REV2 · 7: deshacer no la devuelve'; end if;
  if exists (select 1 from public.conta_impuesto_303_apuntes(c, 2026, '4T') ap where ap.source_id = u) then raise exception 'REV2 · 7: deshecha y sigue en el 303'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  if (public._conta_estimacion_recibidas_solas(c) ->> 'guardadas')::int <> 0 then raise exception 'REV2 · 7: deshecha y vuelve sola'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  perform public.conta_recibida_iva_no_deducible(u, false, null, null, 'Prueba REV2');
  select * into v from public.supplier_invoice where id = u;
  if v.vat_operation is distinct from 'intra_servicios' or v.tax_base_total <> 24.2 or v.tax_total <> 5.08 then raise exception 'REV2 · 7: sin la marca no se autoliquida (% % %)', v.vat_operation, v.tax_base_total, v.tax_total; end if;
  -- … una persona la marca otra vez: los importes de su papel.
  perform public.conta_recibida_iva_no_deducible(u, true, 'otro', 'Prueba', 'Prueba REV2');
  select * into v from public.supplier_invoice where id = u;
  if v.vat_operation is not null or v.tax_base_total <> 20 or v.tax_total <> 4.2 then raise exception 'REV2 · 7: marcada a mano no vuelve a su papel'; end if;
  -- … en los libros y con el trimestre abierto, se puede cambiar; y deja de ir al gasto.
  perform public.conta_recibida_iva_no_deducible(w, false, null, null, 'Prueba REV2');
  if public._conta_iva_al_gasto(w) is not null or (select ap.deductible_amount from public.conta_impuesto_303_apuntes(c, 2026, '4T') ap where ap.source_id = w) is distinct from 10.5 then raise exception 'REV2 · 7: sin la marca no se deduce'; end if;

  -- 8 · En Cegid o en un trimestre ya presentado, no se cambia.
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como) values (a, c, 'recibida', 2026, 1, 77, w, 'nueva');
  begin
    perform public.conta_recibida_iva_no_deducible(w, true, 'ticket_sin_nif', null, 'Prueba REV2'); raise exception 'REV2 · 8: estaba en Cegid y se ha cambiado' using errcode = 'P0001';
  exception when sqlstate '22023' then if sqlerrm !~ 'Cegid' then raise; end if; end;
  delete from public.conta_estimacion_erp10 where company_id = c;
  update public.supplier_invoice set invoice_date = '2026-08-05' where id = w;
  begin
    perform public.conta_recibida_iva_no_deducible(w, true, 'ticket_sin_nif', null, 'Prueba REV2'); raise exception 'REV2 · 8: de un trimestre pasado y se ha cambiado' using errcode = 'P0001';
  exception when sqlstate '22023' then if sqlerrm !~ 'presentado o cerrado' then raise; end if; end;
  update public.supplier_invoice set invoice_date = '2026-12-06' where id = w;
  -- … y la que manda Cegid (COM1) no se suma dos veces.
  perform public.conta_recibida_iva_no_deducible(w, true, 'ticket_sin_nif', null, 'Prueba REV2');
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como) values (a, c, 'recibida', 2026, 1, 77, w, 'nueva');
  insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura, gasto, iva_gasto) values (a, c, 2026, 1, 77, 1, 60.5, 10.5);
  if (select count(*) from public.conta_estimacion_gasto_erp10(c) g where g.documento_id = w) <> 1 or (select count(*) from public.conta_estimacion_iva_al_gasto_erp10(c) g where g.documento_id = w) <> 1 then
    raise exception 'REV2 · 8: leída de Cegid sale dos veces'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  delete from public.conta_estimacion_erp10_tipo where company_id = c; delete from public.conta_estimacion_erp10 where company_id = c;

  -- 9 · «Sin ROI» no es un ticket: ni sus importes ni el 303 cambian.
  update public.supplier_invoice set vat_non_deductible = true, vat_non_deductible_reason = 'sin_roi' where id = t;
  select * into v from public.supplier_invoice where id = t;
  if public._conta_iva_al_gasto(t) is not null or v.tax_total <> 6.93 or (select ap.deductible_amount from public.conta_impuesto_303_apuntes(c, 2026, '4T') ap where ap.source_id = t) is distinct from 6.93 then raise exception 'REV2 · 9: «sin ROI» cambia'; end if;

  -- 10 · Dos actividades: la de casi todas sus compras (95 de cada 100, de diez o más); si no, a una persona.
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, started_on) values (act2, a, c, 'professional', 'OTRA ACTIVIDAD DE PRUEBA', false, '2020-01-01');
  o := pg_temp.recibida(a, c, bar, 'B-1', '2026-12-10', 12, pg_temp.leida(null, null, 'B99999995'));
  if coalesce(public._conta_estimacion_recibida_segura(o) ->> 'motivo', '') !~ 'qué actividad' then raise exception 'REV2 · 10: con dos actividades da %', public._conta_estimacion_recibida_segura(o); end if;
  for k in 1..20 loop
    f := pg_temp.recibida(a, c, cons, 'C-9' || k, '2026-10-01'::date + k, 200 + k, null); update public.supplier_invoice set status = 'aprobada' where id = f;
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero) values (a, c, 'recibida', f, act, '01', 100 + k);
  end loop;
  r := public._conta_estimacion_recibida_segura(o);
  if not (r ->> 'segura')::boolean or (r ->> 'actividad')::uuid <> act or not (r ->> 'ticket')::boolean then raise exception 'REV2 · 10: con casi todas en una da %', r; end if;
  update public.conta_estimacion_grupo set actividad_id = act2 where company_id = c and numero in (101, 102, 103);
  if coalesce(public._conta_estimacion_recibida_segura(o) ->> 'motivo', '') !~ 'qué actividad' then raise exception 'REV2 · 10: con 3 en la otra se guardaría sola'; end if;
  -- … y el ticket de un proveedor cuya última fue un bien, a una persona.
  update public.conta_estimacion_grupo set actividad_id = act where company_id = c;
  f := pg_temp.recibida(a, c, bar, 'B-0', '2026-11-10', 700, null); update public.supplier_invoice set status = 'aprobada' where id = f;
  insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero) values (a, c, 'recibida', f, act, '29', 200);
  if coalesce(public._conta_estimacion_recibida_segura(o) ->> 'motivo', '') !~ 'gasto corriente' then raise exception 'REV2 · 10: el ticket iría a un bien'; end if;

  -- 11 · Nadie de fuera las llama.
  for x in select unnest(array['_conta_iva_al_gasto(uuid)', '_conta_recibida_para_quien(uuid)', '_conta_grupo_proveedor_nuevo(uuid,boolean)', '_conta_actividad_de_las_compras(uuid,date)',
                               '_conta_recibida_papel(uuid)', '_conta_ticket_al_gasto(uuid,text)', '_conta_estimacion_recibida_segura(uuid)', '_conta_estimacion_recibidas_solas(uuid)', '_conta_lectura_vale(uuid)']) fn loop
    if has_function_privilege('authenticated', 'public.' || x.fn, 'execute') or has_function_privilege('anon', 'public.' || x.fn, 'execute') then raise exception 'REV2 · 11: la app puede llamar a %', x.fn; end if;
  end loop;
  if not has_function_privilege('authenticated', 'public.conta_estimacion_gasto_erp10(uuid)', 'execute') then raise exception 'REV2 · 11: la app ya no lee el gasto'; end if;
  raise notice 'REV2: todo bien';
end $$;

-- 12 · La vuelta atrás deja las siete de antes y quita las nuevas.
\i supabase/vuelta-atras/20261225T0030_yg4p2r_rev2_nuevos_y_tickets.down.sql
do $$ declare f text; begin
  foreach f in array array['_conta_lectura_vale(uuid)', '_conta_estimacion_recibida_segura(uuid)', '_conta_estimacion_recibidas_solas(uuid)', '_conta_recibida_ue(uuid)', 'conta_estimacion_gasto_erp10(uuid)',
                           'conta_estimacion_iva_al_gasto_erp10(uuid)', 'conta_impuesto_303_apuntes(uuid,integer,text)'] loop
    if pg_get_functiondef(('public.' || f)::regprocedure) ~ 'REV2' then raise exception 'REV2 · 12: % no vuelve a como estaba', f; end if;
  end loop;
  if to_regprocedure('public._conta_iva_al_gasto(uuid)') is not null or exists (select 1 from pg_trigger where tgname = 'rev2_iva_al_gasto') then raise exception 'REV2 · 12: quedan piezas nuevas'; end if;
end $$;
rollback;
