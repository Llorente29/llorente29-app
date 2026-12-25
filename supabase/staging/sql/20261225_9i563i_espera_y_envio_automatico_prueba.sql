-- supabase/staging/sql/20261225_9i563i_espera_y_envio_automatico_prueba.sql
--
-- SOLO STAGING. Prueba de 20261225T2200_9i563i_espera_y_envio_automatico, en la cuenta A de pruebas, con clientes, notas y cargos inventados (T11),
-- y ROLLBACK: staging no cambia.
--   1. La 2200, dos veces; el día de la factura con y sin días de espera (fin de semana, 6 de enero, Semana Santa).
--   2. Una nota cobrada dentro de la espera no se factura; el historial dice el día; el CRM no la da por tarde.
--   3. «Cobrado sin factura»: la lista dice de qué nota es y cuándo sale; el correo del control diario no la cuenta hasta que pasa su día.
--   4. Devuelta dentro de la espera: sin factura. Pasada la espera, la otra sí se factura. Lo mismo con una nota de trabajo extra.
--   5. El envío automático nace desconectado; un administrador de la cuenta no lo conecta; el de la plataforma sí, y queda apuntado.
--   6. Mueve la llave «enviar» de la empresa que emite sola, nunca la de «emitir». Nadie escribe en la tabla a mano.
--   7. Desconectado, la base no deja empezar el envío de la factura de una nota; conectado, pasa a la comprobación siguiente.
--   8. La vuelta atrás, y otra vez la 2200.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

-- 1 · La 2200, dos veces, y el día de la factura.
\i supabase/migrations/20261225T2200_9i563i_espera_y_envio_automatico.sql
\i supabase/migrations/20261225T2200_9i563i_espera_y_envio_automatico.sql
create temp table _g (clave text primary key, v text) on commit drop;
grant all on _g to public;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid;
begin
  select c.id into e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if e is null then raise exception 'PRUEBA ESP: la cuenta A no tiene empresa.'; end if;
  insert into _g values ('e', e::text), ('con_plan', (exists (select 1 from public.company_account where company_id = e))::text);
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, retencion_pct, factura_espera_dias) values (e, v_acc, false, 0, null)
  on conflict (company_id) do update set precios_con_iva = false, retencion_pct = 0, factura_espera_dias = null;
  -- Sin espera, como siempre: un día hábil después de verlo.
  if public._conta_cobro_factura_dia(e, '2027-01-06 04:19+01', '2027-01-04') <> date '2027-01-07' then raise exception 'ESP · 1: sin espera, el día hábil siguiente.'; end if;
  if public._conta_cobro_factura_dia(e, null, '2027-01-04') is not null then raise exception 'ESP · 1: sin verlo cobrado no hay día.'; end if;
  update public.conta_gestoria_ajustes set factura_espera_dias = 5 where company_id = e;
  if public._conta_cobro_factura_dia(e, '2027-01-06 04:19+01', '2027-01-04') <> date '2027-01-12' then raise exception 'ESP · 1: cargo el lunes 4/01, factura el martes 12/01.'; end if;
  if public._conta_cobro_factura_dia(e, '2027-02-08 04:19+01', '2027-02-04') <> date '2027-02-12' then raise exception 'ESP · 1: cargo el jueves 4/02, factura el viernes 12/02.'; end if;
  if public._conta_cobro_factura_dia(e, '2027-03-25 04:19+01', '2027-03-23') <> date '2027-04-02' then raise exception 'ESP · 1: Viernes Santo y Lunes de Pascua no cuentan.'; end if;
  -- Visto cobrado tarde: nunca antes de un día hábil después de verlo.
  if public._conta_cobro_factura_dia(e, '2027-01-15 04:19+01', '2027-01-04') <> date '2027-01-18' then raise exception 'ESP · 1: visto el viernes 15, el lunes 18.'; end if;
  if public._conta_cobro_factura_dia(e, '2027-01-06 04:19+01', null) <> date '2027-01-07' then raise exception 'ESP · 1: sin día de cargo, como siempre.'; end if;
  raise notice 'ESP · 1: carga dos veces y los días salen. OK';
end $$;

-- 2 · Tres notas del mes y una de trabajo extra, cobradas.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := (select v::uuid from _g where clave = 'e'); i int; r jsonb;
begin
  if (select v from _g where clave = 'con_plan') = 'false' then perform public.company_chart_activate(e, false, 'Prueba ESP'); end if;
  for i in 1..4 loop
    r := public.party_save_customer(v_acc, null, 'Cliente Inventado ESP ' || i, (array['12345678Z', '00000000T', '00000001R', '00000002W'])[i], '{}'::jsonb, 'Prueba ESP');
    insert into _g values ('c' || i, r->>'party_id');
  end loop;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := (select v::uuid from _g where clave = 'e'); v_hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_f jsonb; i int; r jsonb; r1 public.conta_recibo; v_t text; v_dia date;
begin
  if not exists (select 1 from public.fiscal_year where company_id = e and v_hoy between starts_on and ends_on) then
    insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
    values (v_acc, e, extract(year from v_hoy)::text, make_date(extract(year from v_hoy)::int, 1, 1), make_date(extract(year from v_hoy)::int, 12, 31));
  end if;
  delete from public.invoice_series where company_id = e and code = '1';
  insert into public.invoice_series (account_id, company_id, code, name, doc_type, digits, reset_yearly, starts_at, is_default, is_active, formato)
  values (v_acc, e, '1', 'Notas (Prueba ESP)', 'invoice', 1, true, 900, false, true, '{año}/{serie}/{número}');
  v_f := jsonb_build_object('lineas', jsonb_build_array(jsonb_build_object('concepto', 'Asesoría', 'cantidad', 1, 'precioCent', 10000, 'baseCent', 10000, 'ivaPct', 21, 'ivaCent', 2100, 'retencionPct', 0, 'retencionCent', 0)),
    'baseCent', 10000, 'ivaCent', 2100, 'retencionCent', 0, 'totalCent', 12100);
  for i in 1..3 loop
    insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, lineas, total_cent, factura, cobrar_cent, decision, estado, entorno,
      mandato_gc_id, gc_cobro_id, gc_estado, cargo_el, enviado_at, enviado_por, enviado_por_name, numero, emitida_at, emitida_por_name)
    select v_acc, e, x.v::uuid, to_char(v_hoy, 'YYYY-MM'), 'recibo:' || e || ':' || x.v || ':' || to_char(v_hoy, 'YYYY-MM'), '[]'::jsonb, 12100, v_f, 12100, 'aprobado', 'enviado', 'pruebas',
      'MD0000ESP' || i, 'PM0000ESP' || i, 'pending_submission', v_hoy - 4, now(), 'c01a0000-0000-4000-8000-0000000000a1', 'Persona Prueba A', 'NC-' || to_char(v_hoy, 'YYYY') || '-9000' || i, now(), 'Persona Prueba A'
      from _g x where x.clave = 'c' || i;
    -- Cargadas hace cuatro días naturales: dentro de los cinco hábiles. La 3, hace veinte: ya fuera.
    insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda)
    values (e, 'PM0000ESP' || i, v_acc, 'MD0000ESP' || i, 'confirmed', case when i = 3 then v_hoy - 20 else v_hoy - 4 end, 121, 'EUR');
    insert into _g select 'r' || i, id::text from public.conta_recibo where company_id = e and gc_cobro_id = 'PM0000ESP' || i;
  end loop;
  perform public.conta_cobro_seguir(e);
  -- Vistas cobradas hace seis días: sin la espera, ya se facturarían las tres.
  update public.conta_recibo set cobrado_visto_at = now() - interval '6 days' where company_id = e and gc_cobro_id like 'PM0000ESP%';
  v_dia := public._conta_cobro_factura_dia(e, now() - interval '6 days', v_hoy - 4);
  select * into r1 from public.conta_recibo where id = (select v::uuid from _g where clave = 'r1');
  select texto into v_t from public.conta_recibo_evento where recibo_id = r1.id and tipo = 'cobrado' order by cuando desc limit 1;
  if v_t not like '%se factura el ' || to_char(greatest(v_dia, public._conta_cobro_facturable_el(now())), 'DD/MM/YYYY') || '.' then raise exception 'ESP · 2: el historial dice «%» y toca el %.', v_t, v_dia; end if;
  r := public._conta_crm_cobro_marca(r1.id);
  if (r->>'factura_tarde')::boolean or (r->>'factura_debia_salir')::date < v_dia then raise exception 'ESP · 2: el CRM la da por tarde dentro de la espera: %.', r; end if;
  raise notice 'ESP · 2: cobrada y en espera hasta el %. OK', v_dia;
end $$;

-- 3 · «Cobrado sin factura» y su correo.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := (select v::uuid from _g where clave = 'e'); v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_t text; v_n int; v_dia date;
begin
  delete from public.conta_cobrado_vigilancia_config;
  insert into public.conta_cobrado_vigilancia_config (company_id, account_id, desde, lunes_desde) values (e, v_acc, v_hoy - 10, v_hoy + 60);
  select motivo into v_t from public._conta_cobrado_sin_factura(e, v_hoy - 10) where clave = 'PM0000ESP1';
  select sale_el into v_dia from public._conta_cobro_en_espera(e, v_hoy) where gc_id = 'PM0000ESP1';
  if v_t is distinct from 'Es de la nota NC-' || to_char(v_hoy, 'YYYY') || '-90001: su factura sale sola el ' || to_char(v_dia, 'DD/MM/YYYY') || '.' then raise exception 'ESP · 3: la lista dice «%».', v_t; end if;
  -- La 1 y la 2 están en espera; otro cobro de los mismos días, sin nota, sí se avisa.
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, estado, fecha, importe, moneda) values (e, 'PM0000ESP9', v_acc, 'paid_out', v_hoy - 5, 33, 'EUR');
  perform public.conta_cobrado_sin_factura_vigilar(v_hoy);
  select count(*) into v_n from public.conta_cobrado_vigilancia_visto where company_id = e and clave in ('PM0000ESP1', 'PM0000ESP2');
  if v_n <> 0 then raise exception 'ESP · 3: el control diario avisa de una nota en espera.'; end if;
  if not exists (select 1 from public.conta_cobrado_vigilancia_visto where company_id = e and clave = 'PM0000ESP9') then raise exception 'ESP · 3: el control diario calla lo que no es de una nota.'; end if;
  -- Pasado su día sin factura, sí se avisa.
  perform public.conta_cobrado_sin_factura_vigilar(v_dia + 1);
  select count(*) into v_n from public.conta_cobrado_vigilancia_visto where company_id = e and clave in ('PM0000ESP1', 'PM0000ESP2');
  if v_n <> 2 then raise exception 'ESP · 3: pasado su día, el control diario tenía que avisar de las dos (%).', v_n; end if;
  delete from public.conta_gc_cobro where company_id = e and gc_id = 'PM0000ESP9';
  raise notice 'ESP · 3: la lista dice cuándo sale y el correo espera a su día. OK';
end $$;

-- 4 · La 2 se devuelve dentro de la espera; la 3 ya la pasó y se factura; la 1 sigue esperando. Y una nota de trabajo extra, igual.
-- GoCardless ya había ingresado la 2: tampoco se factura.
update public.conta_gc_cobro set estado = 'failed', motivo = 'insufficient_funds', payout_gc_id = 'PO0000ESP2' where gc_id = 'PM0000ESP2';
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := (select v::uuid from _g where clave = 'e'); v_hoy date := (now() at time zone 'Europe/Madrid')::date; r jsonb; x record;
begin
  r := public.conta_cobro_seguir(e);
  if (r->>'facturadas')::int <> 1 or (r->>'esperan')::int <> 1 or (r->>'fallos')::int <> 0 then
    raise exception 'ESP · 4: tenía que facturar la 3 y esperar la 1: % (%).', r, (select string_agg(texto, ' | ') from public.conta_recibo_evento where company_id = e and tipo = 'fallo');
  end if;
  select (select invoice_id from public.conta_recibo where gc_cobro_id = 'PM0000ESP1' and company_id = e) a, (select invoice_id from public.conta_recibo where gc_cobro_id = 'PM0000ESP2' and company_id = e) b,
         (select invoice_id from public.conta_recibo where gc_cobro_id = 'PM0000ESP3' and company_id = e) c into x;
  if x.a is not null or x.b is not null or x.c is null then raise exception 'ESP · 4: facturas donde no toca: %.', x; end if;
  -- El día de la 1 (se adelanta el cargo): ya se factura.
  update public.conta_gc_cobro set fecha = v_hoy - 20 where company_id = e and gc_id = 'PM0000ESP1';
  r := public.conta_cobro_seguir(e);
  if (r->>'facturadas')::int <> 1 or (r->>'esperan')::int <> 0 then raise exception 'ESP · 4: pasada la espera, la 1 no se factura: %.', r; end if;
  r := public.conta_cobro_seguir(e);
  if (r->>'facturadas')::int <> 0 or exists (select 1 from public.conta_recibo where gc_cobro_id = 'PM0000ESP2' and company_id = e and invoice_id is not null) then
    raise exception 'ESP · 4: devuelta después de ingresada y dentro de la espera, se ha facturado: %.', r;
  end if;
  raise notice 'ESP · 4: devuelta en la espera, sin factura; pasada, con ella. OK';
end $$;
-- Una nota de trabajo extra del cliente 4, como la deja «Trabajo extra», con su cargo cobrado dentro de la espera.
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := gen_random_uuid(); c uuid := (select v::uuid from _g where clave = 'c4');
begin
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values (v_s, v_acc, e, 'esp-inventado', 'Servicio Inventado ESP', 'fijo_mes');
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (e, c, v_acc, 9704, 'CU0000ESP4')
  on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id;
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (e, 'MD0000ESP4', v_acc, 'CU0000ESP4', 'active');
  insert into _g values ('s', v_s::text);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; n uuid;
begin
  r := public.conta_trabajo_extra_apuntar(e, (select v::uuid from _g where clave = 'c4'), (select v::uuid from _g where clave = 's'), 'Aparte inventado', 10000, 'aparte', 1, null, null, 'domiciliacion', 'esp-clave-1');
  n := (r->'plazos'->0->>'nota')::uuid;
  insert into _g values ('x', n::text);
  perform public.conta_extra_nota_emitir(n, (select total_cent from public.conta_extra_nota where id = n));
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e uuid := (select v::uuid from _g where clave = 'e'); v_hoy date := (now() at time zone 'Europe/Madrid')::date; n public.conta_extra_nota; r jsonb;
begin
  update public.conta_extra_nota set estado = 'enviada', gc_cobro_id = 'PM0000ESP4', gc_estado = 'pending_submission', mandato_gc_id = 'MD0000ESP4', entorno = 'pruebas',
         enviado_por = 'c01a0000-0000-4000-8000-0000000000a1', enviado_por_name = 'Persona Prueba A', cargo_el = v_hoy - 4, cobrado_visto_at = now() - interval '6 days'
   where id = (select v::uuid from _g where clave = 'x') returning * into n;
  insert into public.conta_gc_cobro (company_id, gc_id, account_id, mandato_gc_id, estado, fecha, importe, moneda) values (e, 'PM0000ESP4', v_acc, 'MD0000ESP4', 'confirmed', v_hoy - 4, n.total_cent / 100.0, 'EUR');
  r := public.conta_extra_nota_seguir(e);
  if (r->>'facturadas')::int <> 0 or (r->>'esperan')::int <> 1 then raise exception 'ESP · 4: el trabajo extra no espera: %.', r; end if;
  -- Un cargo de hace semanas que nadie ha visto cobrado (el seguimiento no pasa) no espera para siempre: cuenta desde el cargo y avisa.
  if public._conta_cobro_factura_dia(e, (v_hoy - 30)::timestamptz, v_hoy - 30) >= v_hoy then raise exception 'ESP · 4: un cargo de hace un mes sigue esperando.'; end if;
  update public.conta_extra_nota set cobrado_visto_at = null where id = n.id;
  update public.conta_gc_cobro set fecha = v_hoy - 30 where company_id = e and gc_id = 'PM0000ESP4';
  if exists (select 1 from public._conta_cobro_en_espera(e, v_hoy) x where x.gc_id = 'PM0000ESP4') then raise exception 'ESP · 4: sin seguimiento, espera para siempre.'; end if;
  update public.conta_extra_nota set cobrado_visto_at = now() - interval '6 days' where id = n.id;
  update public.conta_gc_cobro set fecha = v_hoy - 4 where company_id = e and gc_id = 'PM0000ESP4';
  if not exists (select 1 from public._conta_cobro_en_espera(e, v_hoy) x where x.gc_id = 'PM0000ESP4' and x.nota = n.numero) then raise exception 'ESP · 4: el trabajo extra no sale entre lo que espera.'; end if;
  update public.conta_gc_cobro set fecha = v_hoy - 20 where company_id = e and gc_id = 'PM0000ESP4';
  r := public.conta_extra_nota_seguir(e);
  if (r->>'facturadas')::int <> 1 then raise exception 'ESP · 4: pasada la espera, el trabajo extra no se factura: %.', r; end if;
  raise notice 'ESP · 4: el trabajo extra, igual. OK';
end $$;

-- 5 · El envío automático nace desconectado y solo lo mueve el administrador de la plataforma.
insert into public.conta_qbo_solo (company_id, account_id, emitir, enviar, encendido_por)
select (select v::uuid from _g where clave = 'e'), 'c01a0000-0000-4000-8000-00000000000a', false, false, 'Prueba ESP' on conflict (company_id) do update set emitir = false, enviar = false;
delete from public.platform_admins where user_id = 'c01a0000-0000-4000-8000-0000000000a1';
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; ok boolean := false;
begin
  r := public.conta_envio_solo_ver(e);
  if (r->>'conectado')::boolean or (r->>'puede')::boolean or (r->>'pendientes')::int <> 3 or (r->>'espera_dias')::int <> 5 or not (r->>'emision_apagada')::boolean then raise exception 'ESP · 5: al nacer dice %.', r; end if;
  begin perform public.conta_envio_solo_poner(e, true); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'ESP · 5: un administrador de la cuenta ha conectado el envío.'; end if;
  ok := false;
  begin insert into public.conta_envio_solo_cambio (account_id, company_id, conectado, por_id, por_nombre) values ('c01a0000-0000-4000-8000-00000000000a', e, true, auth.uid(), 'x');
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'ESP · 6: un usuario escribe en la tabla a mano.'; end if;
  ok := false;
  begin perform public.conta_envio_solo_conectado(e); exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'ESP · 6: un usuario llama a la función del servidor.'; end if;
end $$;
reset role;

-- 7 · Desconectado, la base no deja empezar el envío.
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare e uuid := (select v::uuid from _g where clave = 'e'); v_inv uuid := (select invoice_id from public.conta_recibo where id = (select v::uuid from _g where clave = 'r3')); v_m text;
begin
  update public.accounts set is_demo = false where id = 'c01a0000-0000-4000-8000-00000000000a';
  delete from public.conta_envio_facturas_ajuste where company_id = e;
  begin
    perform public.conta_envio_factura_nota_empezar(v_inv);
    raise exception 'ESP · 7: desconectado, ha empezado un envío.';
  exception when check_violation then
    get stacked diagnostics v_m = message_text;
    if v_m not like 'El envío automático de facturas está desconectado%' then raise exception 'ESP · 7: dice «%».', v_m; end if;
  end;
  begin
    perform public.conta_envio_factura_extra_empezar((select invoice_id from public.conta_extra_nota where id = (select v::uuid from _g where clave = 'x')));
    raise exception 'ESP · 7: desconectado, ha empezado el envío de un trabajo extra.';
  exception when check_violation then
    get stacked diagnostics v_m = message_text;
    if v_m not like 'El envío automático de facturas está desconectado%' then raise exception 'ESP · 7: el trabajo extra dice «%».', v_m; end if;
  end;
  if exists (select 1 from public.conta_factura_envio where company_id = e) then raise exception 'ESP · 7: ha quedado un envío apuntado.'; end if;
  -- Lo que se cuenta como «sin enviar»: un fallo pasajero vuelve a salir; uno de verdad, no.
  perform public._conta_venta_evento(v_inv, 'correo_no', 'No se ha enviado a x: No se ha enviado la 1: Google no contesta ahora mismo (HTTP 503). Las que faltan, se envían más tarde.', '{}'::jsonb, 'Prueba');
  if public._conta_envio_solo_pendientes(e) <> 3 then raise exception 'ESP · 7: un fallo pasajero deja de contar: %.', public._conta_envio_solo_pendientes(e); end if;
  begin
    perform public._conta_venta_evento(v_inv, 'correo_no', 'No se ha enviado a x: No se ha enviado la 1 a x: Gmail lo ha rechazado (dirección).', '{}'::jsonb, 'Prueba');
    if public._conta_envio_solo_pendientes(e) <> 2 then raise exception 'ESP · 7: un rechazo de verdad sigue contando: %.', public._conta_envio_solo_pendientes(e); end if;
    raise exception 'deshacer' using errcode = 'P0099';
  exception when sqlstate 'P0099' then null; end;
end $$;

insert into public.platform_admins (user_id, full_name, role) values ('c01a0000-0000-4000-8000-0000000000a1', 'Persona Prueba A', 'ceo');
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare e uuid := (select v::uuid from _g where clave = 'e'); r jsonb; ok boolean := false;
begin
  begin perform public.conta_envio_solo_poner(e, null); exception when invalid_parameter_value then ok := true; end;
  if not ok then raise exception 'ESP · 5: sin decir qué, ha hecho algo.'; end if;
  r := public.conta_envio_solo_poner(e, false);
  if r->>'frase' <> 'El envío automático ya estaba desconectado.' then raise exception 'ESP · 5: desconectar sin estar conectado dice «%».', r->>'frase'; end if;
  r := public.conta_envio_solo_poner(e, true);
  if r->>'frase' not like 'Conectado:%Las 3 que ya estaban hechas%' then raise exception 'ESP · 5: al conectar dice «%».', r->>'frase'; end if;
  r := public.conta_envio_solo_poner(e, true);
  if r->>'frase' <> 'El envío automático ya estaba conectado.' then raise exception 'ESP · 5: dos veces dice «%».', r->>'frase'; end if;
  r := public.conta_envio_solo_ver(e);
  if not (r->>'conectado')::boolean or not (r->>'puede')::boolean or r->>'por' is null or r->>'at' is null then raise exception 'ESP · 5: conectado dice %.', r; end if;
  if (select count(*) from public.conta_envio_solo_cambio where company_id = e) <> 1 then raise exception 'ESP · 5: el historial no tiene una fila.'; end if;
end $$;
reset role;
do $$
declare e uuid := (select v::uuid from _g where clave = 'e'); q public.conta_qbo_solo;
begin
  select * into q from public.conta_qbo_solo where company_id = e;
  if not q.enviar or q.emitir then raise exception 'ESP · 6: las llaves quedan emitir %, enviar %.', q.emitir, q.enviar; end if;
  if exists (select 1 from public.conta_qbo_solo where company_id <> e and enviar) then raise exception 'ESP · 6: ha movido la llave de otra empresa.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare e uuid := (select v::uuid from _g where clave = 'e'); v_inv uuid := (select invoice_id from public.conta_recibo where id = (select v::uuid from _g where clave = 'r3')); v_m text;
begin
  begin
    perform public.conta_envio_factura_nota_empezar(v_inv);
    raise exception 'ESP · 7: sin el envío de la empresa encendido, ha empezado.';
  exception when check_violation then
    get stacked diagnostics v_m = message_text;
    if v_m not like 'El envío de facturas a clientes está apagado%' then raise exception 'ESP · 7: conectado dice «%».', v_m; end if;
  end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
select public.conta_envio_solo_poner((select v::uuid from _g where clave = 'e'), false);
reset role;
select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '', true);
do $$
declare e uuid := (select v::uuid from _g where clave = 'e');
begin
  if public.conta_envio_solo_conectado(e) or (select enviar from public.conta_qbo_solo where company_id = e) then raise exception 'ESP · 5: desconectado, sigue conectado.'; end if;
  if (select string_agg(conectado::text, ',' order by id) from public.conta_envio_solo_cambio where company_id = e) <> 'true,false' then raise exception 'ESP · 5: el historial no guarda las dos veces.'; end if;
  raise notice 'ESP · 5, 6 y 7: el envío automático nace desconectado, lo mueve solo la plataforma y queda apuntado. OK';
end $$;

-- 8 · La vuelta atrás, y otra vez la 2200.
\i supabase/vuelta-atras/20261225T2200_9i563i_espera_y_envio_automatico.down.sql
do $$ begin
  if to_regprocedure('public.conta_envio_solo_poner(uuid,boolean)') is not null or to_regclass('public.conta_envio_solo_cambio') is not null
     or to_regprocedure('public._conta_cobro_factura_dia(uuid,timestamptz,date)') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_gestoria_ajustes' and column_name = 'factura_espera_dias')
     or (select prosrc from pg_proc where oid = 'public.conta_cobro_seguir(uuid)'::regprocedure) not like '%_conta_cobro_facturable_el%' then
    raise exception 'ESP · 8: la vuelta atrás no deja todo como estaba.';
  end if;
end $$;
\i supabase/migrations/20261225T2200_9i563i_espera_y_envio_automatico.sql
do $$ begin raise notice 'ESP · 8: la vuelta atrás deja todo como estaba y la 2200 vuelve a cargar. OK'; end $$;

rollback;
