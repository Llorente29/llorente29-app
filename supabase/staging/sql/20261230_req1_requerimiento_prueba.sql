-- supabase/staging/sql/20261230_req1_requerimiento_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de REQ1 (20261230T2230_4ujgub_req1_requerimiento), en ROLLBACK. Todo inventado.
--   1 · Una persona la pide: sin PDF, no; con él, se lee primero y se escribe después, cada trabajo una vez.
--   2 · El expediente: el periodo, lo que suma el libro, las facturas y cuáles de las que nombra la carta están (número y NIF).
--   3 · Un fallo se reintenta tres veces; una parada de la IA no gasta intento. Lo que ha cambiado una persona no se pisa.
--   4 · Sola solo trabaja donde se recoge contacto@, y no avisa ni crea tareas.
--   5 · La empleada que no lleva impuestos no ve libros ni borrador. B no ve nada de A. Una persona no guarda lecturas ni lee las tablas.
--   6 · La vuelta atrás, limpia.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA REQ1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_respuesta_toca()') is null then raise exception 'PRUEBA REQ1 · 0: falta la 2230 delante.'; end if;
end $$;
delete from public.conta_cyn_notificacion where account_id = 'c01a0000-0000-4000-8000-00000000000a';

create temporary table req1 (k text primary key, id uuid) on commit drop;
grant all on req1 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_nif text := public.party_nif('B' || lpad((floor(random() * 99999999))::int::text, 8, '0')); v_p uuid; v_c uuid; v_n uuid; v_s uuid := gen_random_uuid(); i int;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Requerida Inventada SL', v_nif, 'manual') returning id into v_p;
  insert into public.conta_gestoria_cliente (account_id, party_id) values (a, v_p);
  insert into public.company (account_id, legal_name, tax_id) values (a, 'Requerida Inventada SL', v_nif) returning id into v_c;
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, via, tipo, asunto, puesta_at, abrir_hasta, origen) values (a, v_p, 'Agencia Tributaria', 'otra', 'requerimiento', 'Requerimiento inventado', now(), now() + interval '10 days', 'manual') returning id into v_n;
  insert into req1 values ('p', v_p), ('c', v_c), ('n', v_n), ('s', v_s);
  set local session_replication_role = replica;
  insert into public.supplier_invoice (id, account_id, company_id, raw_document_url) values (v_s, a, v_c, 'inventado/1.pdf');
  for i in 1..2 loop
    insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, number, issue_date, counterpart_tax_id, counterpart_name, tax_base, tax_rate, tax_amount, deductible_amount, source_type, source_id)
    values (a, v_c, gen_random_uuid(), 'received', 'F1', 'INV-' || i, '2025-02-10', 'B0000001' || i, 'Proveedor Inventado ' || i, 100 * i, 21, 21 * i, 21 * i, case i when 1 then 'supplier_invoice' else 'manual' end, case i when 1 then v_s end);
  end loop;
  insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, number, issue_date, qualification, tax_base, tax_rate, tax_amount, source_type) values (a, v_c, gen_random_uuid(), 'issued', 'F1', 'E-1', '2025-03-01', 'S1', 1000, 21, 210, 'manual');
  set local session_replication_role = origin;
end $$;
create temporary table req1_antes on commit drop as select (select count(*) from public.conta_crm_aviso) avisos, (select count(*) from public.conta_crm_alta_pendiente) altas, (select count(*) from public.conta_crm_correo_cola) correos, (select count(*) from public.conta_crm_tarea) tareas;

-- ── 1 y 5 · La administradora la pide ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare n uuid := (select id from req1 where k = 'n');
begin
  begin perform public.conta_cyn_respuesta_pedir(n); raise exception 'PRUEBA REQ1 · 1a: la prepara sin documento';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_cyn_lectura_guardar(n, '{}'); raise exception 'PRUEBA REQ1 · 5a: una persona guarda una lectura';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.conta_cyn_respuesta; raise exception 'PRUEBA REQ1 · 5b: una persona lee la tabla';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre, tipo_mime, bytes)
  values ('c01a0000-0000-4000-8000-00000000000a', 'notificacion', (select id from req1 where k = 'n'), 'c01a0000-0000-4000-8000-00000000000a/inventado/' || gen_random_uuid() || '.pdf', 'inventado.pdf', 'application/pdf', 10);
do $$ begin
  -- Sin contacto@ encendido, sola no hace nada.
  update public.conta_cyn_correo set activa = false where account_id = 'c01a0000-0000-4000-8000-00000000000a';
  perform public.conta_cyn_respuesta_encolar();
  if exists (select 1 from public.conta_cyn_lectura where notificacion_id = (select id from req1 where k = 'n')) then raise exception 'PRUEBA REQ1 · 4a: trabaja sola donde no se recoge contacto@'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
select public.conta_cyn_respuesta_pedir((select id from req1 where k = 'n'));
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 1, 2 y 3 · Como el servidor ──
do $$
declare n uuid := (select id from req1 where k = 'n'); t jsonb; e jsonb;
begin
  t := public.conta_cyn_respuesta_toca();
  if t ->> 'que' <> 'leer' or (t ->> 'notificacion_id')::uuid <> n or jsonb_array_length(t -> 'documentos') <> 1 then raise exception 'PRUEBA REQ1 · 1b: no toca leerla: %', t; end if;
  if public.conta_cyn_respuesta_toca() is not null then raise exception 'PRUEBA REQ1 · 1c: el mismo trabajo, dos veces'; end if;
  perform public.conta_cyn_lectura_guardar(n, null, 'La IA no está', true);
  if (select intentos from public.conta_cyn_lectura where notificacion_id = n) <> 0 then raise exception 'PRUEBA REQ1 · 3a: una parada gasta el intento'; end if;
  for i in 1..3 loop
    if public.conta_cyn_respuesta_toca() is null then raise exception 'PRUEBA REQ1 · 3b: no lo reintenta (%)', i; end if;
    perform public.conta_cyn_lectura_guardar(n, null, 'Ilegible');
  end loop;
  if (select estado from public.conta_cyn_lectura where notificacion_id = n) <> 'error' or public.conta_cyn_respuesta_toca() is not null then raise exception 'PRUEBA REQ1 · 3c: no se para a los tres'; end if;
  update public.conta_cyn_lectura set estado = 'pendiente', intentos = 0, tomada_at = null where notificacion_id = n;
  perform public.conta_cyn_respuesta_toca();
  perform public.conta_cyn_lectura_guardar(n, '{"modelo": "303", "ejercicio": 2025, "periodos": ["1T"], "facturas": [{"numero": "inv 1", "nif": "b-00000011"}, {"numero": "INV-2", "nif": "B99999999"}, {"numero": "INV2", "nif": null}]}');
  t := public.conta_cyn_respuesta_toca(); e := t -> 'expediente';
  if t ->> 'que' <> 'escribir' or (e -> 'empresa' ->> 'id')::uuid <> (select id from req1 where k = 'c') then raise exception 'PRUEBA REQ1 · 2a: %', t; end if;
  if jsonb_array_length(e -> 'periodos') <> 1 or (e #>> '{periodos,0,libro,recibidas}')::int <> 2 or (e #>> '{periodos,0,libro,soportado}')::numeric <> 63 or (e #>> '{periodos,0,libro,repercutido}')::numeric <> 210
     or (e #>> '{periodos,0,libro,sin_documento}')::int <> 1 or jsonb_array_length(e -> 'facturas') <> 3 then raise exception 'PRUEBA REQ1 · 2b: %', e; end if;
  if (select jsonb_agg(jsonb_build_array(x -> 'esta', x -> 'documento')) from jsonb_array_elements(e -> 'pedidas') x) <> '[[true, true], [false, false], [true, false]]' then raise exception 'PRUEBA REQ1 · 2c: %', e -> 'pedidas'; end if;
  perform public.conta_cyn_respuesta_guardar(n, 'Borrador inventado de la máquina', '["Falta la factura INV-2"]');
  if public.conta_cyn_respuesta_toca() is not null then raise exception 'PRUEBA REQ1 · 1d: sigue tocando'; end if;
end $$;

-- ── 3 y 5 · La cambia una persona ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare n uuid := (select id from req1 where k = 'n'); v jsonb := public.conta_cyn_respuesta_ver(n);
begin
  if v #>> '{respuesta,borrador}' <> 'Borrador inventado de la máquina' or v #>> '{lectura,estado}' <> 'lista' or v #>> '{expediente,empresa,nombre}' is null then raise exception 'PRUEBA REQ1 · 1e: %', v; end if;
  perform public.conta_cyn_respuesta_escribir(n, 'Lo que ha escrito una persona');
  begin perform public.conta_cyn_respuesta_pedir(n); raise exception 'PRUEBA REQ1 · 3d: pisa lo de una persona';
  exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a6", "role": "authenticated"}', true);
do $$
declare n uuid := (select id from req1 where k = 'n'); v jsonb;
begin
  if not public.conta_impuesto_puede_gestionar((select id from req1 where k = 'c')) then
    v := public.conta_cyn_respuesta_ver(n);
    if v #>> '{expediente,sin_permiso}' <> 'true' or v ->> 'respuesta' is not null or v -> 'expediente' ? 'facturas' then raise exception 'PRUEBA REQ1 · 5c: una empleada ve los libros: %', v; end if;
    begin perform public.conta_cyn_respuesta_escribir(n, 'x'); raise exception 'PRUEBA REQ1 · 5d: una empleada cambia el borrador';
    exception when insufficient_privilege then null; end;
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01b0000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
do $$ begin
  begin perform public.conta_cyn_respuesta_ver((select id from req1 where k = 'n')); raise exception 'PRUEBA REQ1 · 5e: B ve lo de A';
  exception when no_data_found then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare x record;
begin
  perform public.conta_cyn_respuesta_guardar((select id from req1 where k = 'n'), 'Tarde', '[]');
  if (select borrador from public.conta_cyn_respuesta where notificacion_id = (select id from req1 where k = 'n')) <> 'Lo que ha escrito una persona' then raise exception 'PRUEBA REQ1 · 3e: la máquina pisa a la persona'; end if;
  select a.avisos = (select count(*) from public.conta_crm_aviso) and a.altas = (select count(*) from public.conta_crm_alta_pendiente) and a.correos = (select count(*) from public.conta_crm_correo_cola) and a.tareas = (select count(*) from public.conta_crm_tarea) bien into x from req1_antes a;
  if not x.bien then raise exception 'PRUEBA REQ1 · 4b: ha avisado a alguien o ha creado una tarea'; end if;
end $$;

-- ── 6 ──
\i supabase/vuelta-atras/20261230T2230_4ujgub_req1_requerimiento.down.sql
do $$ begin
  if to_regclass('public.conta_cyn_lectura') is not null or to_regprocedure('public.conta_cyn_respuesta_ver(uuid)') is not null then raise exception 'PRUEBA REQ1 · 6: quedan cosas tras la vuelta atrás'; end if;
end $$;
select 'PRUEBA REQ1: bien' resultado;
rollback;
