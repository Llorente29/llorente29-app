-- supabase/staging/sql/20270101_envio_130_131_390_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270101T1830 (rama claude/project-thread-9i78xd), que el ensayo pone delante en la misma sesión: mandar a Hacienda el 130,
-- el 131 y el 390. Todo en una transacción con ROLLBACK, en la gestoría de ejemplo y con datos inventados (T11), en el 4T de 2026.
--   1. El 130 revisado crea su declaración y no sale si falta algo: sin revisar, con otras casillas, sin domiciliar, con una cuenta ajena o sin los
--      trimestres anteriores. 2. Domiciliado, da sus datos; mientras se manda no cambia. 3. Presentado, queda en su pantalla y no se deshace.
--   4. El 131, con su detalle. 5. El 390 sale con el año acabado. 6. Quién lo puede llamar. 7. La vuelta atrás.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA 130/131/390: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_modelo_envio_declaracion(uuid,text,integer,integer,jsonb,text,text,jsonb)') is null then raise exception 'PRUEBA 130/131/390 · 0: falta la 20270101T1830 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);

-- La regla del plazo ya está en staging y en producción (20261217T1340); en la base local, que es solo esquema, no.
insert into public.conta_crm_plazo_regla (form_code, cadence, period, months_after, day, direct_debit, legal_ref)
values ('130', 'quarterly', '4T', 1, 30, true, 'RIRPF (RD 439/2007), art. 110.1') on conflict (form_code, cadence, period) do nothing;

create function pg_temp.dice(p_sql text, p_que text, p_donde text) returns void language plpgsql as $$
declare v_msg text;
begin
  begin execute p_sql; exception when others then v_msg := sqlerrm; end;
  if v_msg is null or v_msg not like p_que then raise exception 'PRUEBA 130/131/390 · %: tenía que decir «%» y dice «%».', p_donde, p_que, coalesce(v_msg, 'nada: ha dejado hacerlo'); end if;
end $$;

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; yo constant uuid := 'c0e20000-0000-4000-8000-0000000000e1';
  cert uuid := gen_random_uuid(); k uuid := gen_random_uuid(); k2 uuid := gen_random_uuid(); u uuid := gen_random_uuid(); b uuid := gen_random_uuid(); d uuid; x jsonb; m public.conta_modelo_fraccionado; r public.tax_return;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_iban constant text := 'ES0000000000000000000000';
  f1 date; f2 date; c130 jsonb; c131 jsonb; ceros jsonb; llama text; det constant jsonb := '{"actividades":[{"epigrafe":"722"}],"iban":"ES1111111111111111111111","casillas":{"15":1}}';
begin
  select jsonb_object_agg(lpad(g::text, 2, '0'), 0) into ceros from generate_series(1, 19) g;
  c130 := ceros || '{"01":10000,"02":4000,"03":6000,"04":1200,"05":300,"06":100,"07":800,"12":800,"14":800,"17":800,"19":800}';
  c131 := (ceros - '16' - '17' - '18' - '19') || '{"01":5000,"02":200,"07":200,"10":200,"13":200,"15":200}';
  update public.company set entity_kind = 'self_employed', legal_name = 'APELLIDO INVENTADO, NOMBRE' where id = emp;
  delete from public.company_activity where company_id = emp;
  delete from public.conta_modelo_fraccionado where company_id = emp;
  delete from public.tax_return where company_id = emp and form_code in ('130', '131', '390') and fiscal_year in (2026, 2099);
  insert into public.treasury_account (id, account_id, company_id, name, kind, iban) values (b, a, emp, 'Banco de prueba envío', 'bank', v_iban);
  insert into public.tax_certificate (id, owner_account_id, subject_name, subject_tax_id_hash, issuer, serial, valid_from, valid_to, fingerprint_sha256, kind, storage, vault_secret_id)
  values (cert, a, 'CERTIFICADO INVENTADO', repeat('0', 64), 'AC DE PRUEBA', '1', now() - interval '1 day', now() + interval '1 year', repeat('a', 63) || '8', 'other', 'vault', gen_random_uuid());

  -- 1 · Lo que no sale.
  llama := format('select public.conta_modelo_envio_declaracion(%L, ''130'', 2026, 4, %L, %%L, %%L)', emp, c130);
  perform pg_temp.dice(format(llama, 'U', v_iban), 'Antes de presentar%alguien tiene que revisarlo.', '1a');
  perform public.conta_modelo_estado(emp, '130', 2026, 4, 'revisado', c130);
  perform pg_temp.dice(format('select public.conta_modelo_envio_declaracion(%L, ''130'', 2026, 4, %L, ''U'', %L)', emp, c130 || '{"01":9999}', v_iban), 'Los libros han cambiado desde que se revisó%', '1b');
  perform pg_temp.dice(format(llama, 'I', null), 'Desde Sumied, el 130 a ingresar se presenta domiciliado%', '1c');
  perform pg_temp.dice(format(llama, 'U', 'ES1111111111111111111111'), 'Esa cuenta no está entre los bancos de la empresa%', '1d');
  perform pg_temp.dice(format(llama, 'U', v_iban), 'En Sumied faltan los 130 presentados de 2026 (1T, 2T, 3T)%', '1e');
  -- La actividad empezó en mayo: el 1T no se presentó ni hace falta.
  insert into public.company_activity (account_id, company_id, kind, cnae_version, description, is_main, vat_regime, income_group, expense_group, started_on)
  values (a, emp, 'professional', '2025', 'ACTIVIDAD DE PRUEBA 130', true, 'general', '01', '18', '2026-05-04');
  perform pg_temp.dice(format(llama, 'U', v_iban), 'En Sumied faltan los 130 presentados de 2026 (2T, 3T)%', '1f');
  insert into public.conta_modelo_fraccionado (account_id, company_id, modelo, ejercicio, trimestre, estado, casillas, presentado_el, presentado_en)
  select a, emp, '130', 2026, q, 'presentado', ceros, '2026-10-20', now() from generate_series(2, 3) q;
  if exists (select 1 from public.tax_return where company_id = emp and form_code = '130' and fiscal_year = 2026) then raise exception 'PRUEBA 130/131/390 · 1g: lo que no sale no deja declaración.'; end if;
  perform pg_temp.dice(format('select public.conta_modelo_envio_declaracion(%L, ''130'', 2099, 4, %L, ''U'', %L)', emp, c130, v_iban), 'Antes de presentar%', '1h');
  perform public.conta_modelo_estado(emp, '130', 2099, 4, 'revisado', c130);
  perform pg_temp.dice(format('select public.conta_modelo_envio_declaracion(%L, ''130'', 2099, 4, %L, ''U'', %L)', emp, c130, v_iban), 'El 4T no ha terminado: se presenta a partir del 01/01/2100.', '1i');

  -- 2 · El plazo del 4T de 2026 es el de la AEAT. Pasado el de domiciliar, no sale; para el resto de la prueba, se alarga (en esta transacción).
  select presentacion, domiciliacion into f1, f2 from public._conta_crm_plazo_por_regla('130', 'quarterly', 2026, '4T');
  if f1 is distinct from date '2027-02-01' or f2 is distinct from date '2027-01-27' then raise exception 'PRUEBA 130/131/390 · 2·: el plazo del 4T: % y %.', f1, f2; end if;
  perform public.conta_modelo_estado(emp, '130', 2025, 4, 'revisado', c130);
  perform pg_temp.dice(format('select public.conta_modelo_envio_declaracion(%L, ''130'', 2025, 4, %L, ''U'', %L)', emp, c130, v_iban), 'Ya no se puede domiciliar (era hasta el %) y desde Sumied el 130 a ingresar%', '2··');
  update public.conta_crm_plazo_regla set months_after = 12, day = 30 where form_code = '130' and cadence = 'quarterly' and period = '4T';
  -- La declaración, con su plazo; otra vez, la misma.
  d := public.conta_modelo_envio_declaracion(emp, '130', 2026, 4, c130, 'U', v_iban);
  if d is distinct from public.conta_modelo_envio_declaracion(emp, '130', 2026, 4, c130, 'U', 'es00 0000 0000 0000 0000 0000') then raise exception 'PRUEBA 130/131/390 · 2a: cada vez hace una declaración.'; end if;
  select * into r from public.tax_return where id = d;
  if r.status <> 'reviewed' or r.amount <> 800 or r.result_kind <> 'to_pay' or r.payment_treasury_account_id <> b or r.due_date < v_hoy or r.due_date_direct_debit is null then
    raise exception 'PRUEBA 130/131/390 · 2b: la declaración: %', to_jsonb(r); end if;
  update public.tax_return set due_date_direct_debit = v_hoy where id = d;
  insert into public.tax_certificate_confirmation (id, certificate_id, owner_account_id, user_id, action, tax_return_id, company_id, expires_at)
  values (k, cert, a, yo, 'file', d, emp, now() + interval '5 minutes'), (k2, cert, a, yo, 'file', d, emp, now() + interval '5 minutes');
  update public.company set legal_name = 'NOMBRE APELLIDO' where id = emp;
  perform pg_temp.dice(format('select public.conta_impuesto_envio_preparar(%L, %L, %L)', d, yo, k), 'El nombre de la empresa tiene que estar escrito «APELLIDOS, NOMBRE» para el 130%', '2c');
  update public.company set legal_name = 'APELLIDO INVENTADO, NOMBRE' where id = emp;
  x := public.conta_impuesto_envio_preparar(d, yo, k);
  if x->>'modelo' <> '130' or x->>'tipo' <> 'U' or x->>'iban' <> v_iban or x->>'nombre' <> 'APELLIDO INVENTADO' or x->>'nombre_pila' <> 'NOMBRE' or x->>'cuenta' <> a::text
     or (x->'casillas') is distinct from c130 then raise exception 'PRUEBA 130/131/390 · 2d: los datos del 130: %', x - 'nif'; end if;
  -- Mientras se manda: ni otro envío, ni cambiar el 130.
  perform pg_temp.dice(format('select public.conta_impuesto_envio_preparar(%L, %L, %L)', d, yo, k2), 'Esta declaración ya se está mandando a Hacienda%', '2e');
  perform pg_temp.dice(format(llama, 'U', v_iban), 'Esta declaración ya se está mandando a Hacienda%', '2f');
  perform pg_temp.dice(format('select public.conta_modelo_estado(%L, ''130'', 2026, 4, ''borrador'')', emp), 'Este 130 se está mandando ahora a Hacienda%', '2g');
  -- Hacienda lo rechaza: se puede volver a borrador, y entonces no sale.
  perform public.conta_impuesto_hacienda_apunte(d, yo, 'present', 'error', array['E1'], 'Hacienda no lo ha aceptado (prueba).', '{}');
  perform public.conta_modelo_estado(emp, '130', 2026, 4, 'borrador');
  if exists (select 1 from public.tax_return where id = d) then raise exception 'PRUEBA 130/131/390 · 2h: al volver a borrador queda su declaración sin presentar.'; end if;
  select * into m from public.conta_modelo_fraccionado where company_id = emp and modelo = '130' and ejercicio = 2026 and trimestre = 4;
  if m.envios is null or not exists (select 1 from jsonb_array_elements(m.envios) z where z->>'mensaje' = 'Hacienda no lo ha aceptado (prueba).') then raise exception 'PRUEBA 130/131/390 · 2i: se pierde lo que pasó al mandarlo: %', m.envios; end if;
  perform pg_temp.dice(format('select public.conta_impuesto_envio_preparar(%L, %L, %L)', d, yo, k2), 'Esa declaración no está.', '2j');
  -- Y si no sale y se presenta fuera, tampoco queda una declaración sin presentar.
  perform public.conta_modelo_estado(emp, '130', 2026, 4, 'revisado', c130);
  d := public.conta_modelo_envio_declaracion(emp, '130', 2026, 4, c130, 'U', v_iban);
  perform public.conta_modelo_presentar(emp, '130', 2026, 4, c130, '2027-01-01', '1300000000000', 'AAAABBBBCCCCDDDD', 'U', v_iban);
  if exists (select 1 from public.tax_return where id = d) then raise exception 'PRUEBA 130/131/390 · 2k: presentado fuera, queda su declaración sin presentar.'; end if;
  perform public.conta_modelo_deshacer_presentado(emp, '130', 2026, 4);
  perform public.conta_modelo_estado(emp, '130', 2026, 4, 'revisado', c130);
  d := public.conta_modelo_envio_declaracion(emp, '130', 2026, 4, c130, 'U', v_iban);
  k2 := gen_random_uuid();
  insert into public.tax_certificate_confirmation (id, certificate_id, owner_account_id, user_id, action, tax_return_id, company_id, expires_at) values (k2, cert, a, yo, 'file', d, emp, now() + interval '5 minutes');
  update public.tax_return set due_date_direct_debit = v_hoy where id = d;
  perform public.conta_impuesto_envio_preparar(d, yo, k2);

  -- 3 · Presentado: en la declaración y en su pantalla, con el mismo justificante. No se deshace.
  insert into public.tax_certificate_use (id, certificate_id, owner_account_id, tax_return_id, company_id, user_id, action, confirmation_id, result)
  values (u, cert, a, d, emp, yo, 'file', k2, 'ok');
  perform public.conta_impuesto_presentada(d, yo, u, 'AAAABBBBCCCCDDDD', '1300000000000', 'EXP-PRUEBA', now(), '{}');
  select * into m from public.conta_modelo_fraccionado where company_id = emp and modelo = '130' and ejercicio = 2026 and trimestre = 4;
  select * into r from public.tax_return where id = d;
  if r.status <> 'filed' or r.filed_via <> 'sumied' or m.estado <> 'presentado' or m.csv <> 'AAAABBBBCCCCDDDD' or m.justificante <> '1300000000000' or m.presentado_el <> v_hoy or m.tipo_declaracion <> 'U'
     or m.iban <> v_iban or m.casillas is distinct from c130 then raise exception 'PRUEBA 130/131/390 · 3a: el 130 presentado: %', to_jsonb(m); end if;
  perform pg_temp.dice(format('update public.conta_modelo_fraccionado set estado = ''revisado'' where id = %L', m.id), 'Este 130 se presentó a Hacienda desde Sumied: no se deshace%', '3b');
  perform pg_temp.dice(format(llama, 'U', v_iban), 'Antes de presentar%', '3c');
  insert into storage.objects (bucket_id, name, metadata) values ('conta-documentos', a || '/impuestos/' || d || '/' || repeat('b', 64) || '.pdf', '{"size":1234,"mimetype":"application/pdf"}');
  perform public.conta_impuesto_justificante_guardar(d, a || '/impuestos/' || d || '/' || repeat('b', 64) || '.pdf', repeat('b', 64), 1234);
  if not exists (select 1 from public.conta_modelo_fraccionado where id = m.id and documento_ruta like '%.pdf' and documento_nombre = '130_2026_4T.pdf' and documento_bytes = 1234) then
    raise exception 'PRUEBA 130/131/390 · 3d: el justificante no llega a la pantalla del 130.'; end if;

  -- 4 · El 131: sin sus actividades no; con ellas, las lleva.
  perform public.conta_modelo_estado(emp, '131', 2026, 4, 'revisado', c131);
  perform pg_temp.dice(format('select public.conta_modelo_envio_declaracion(%L, ''131'', 2026, 4, %L, ''U'', %L)', emp, c131, v_iban), 'Falta el detalle de las actividades del 131.', '4a');
  d := public.conta_modelo_envio_declaracion(emp, '131', 2026, 4, c131, 'U', v_iban, det);
  update public.tax_return set due_date_direct_debit = v_hoy where id = d;
  k := gen_random_uuid();
  insert into public.tax_certificate_confirmation (id, certificate_id, owner_account_id, user_id, action, tax_return_id, company_id, expires_at) values (k, cert, a, yo, 'file', d, emp, now() + interval '5 minutes');
  x := public.conta_impuesto_envio_preparar(d, yo, k);
  -- Del detalle solo pasa lo suyo: ni otra cuenta ni otras casillas.
  if x->>'modelo' <> '131' or x->>'tipo' <> 'U' or x->>'iban' <> v_iban or x->'detalle' ? 'iban' or x->'detalle' ? 'casillas' or x#>'{detalle,actividades}' is distinct from det->'actividades' or (x#>>'{casillas,15}')::numeric <> 200 then raise exception 'PRUEBA 130/131/390 · 4b: los datos del 131: %', x - 'nif'; end if;

  -- 5 · El 390: con el año sin acabar, no; con el año acabado, sus datos.
  insert into public.tax_return (account_id, company_id, form_code, fiscal_year, cadence, period, due_date, status, result_kind, amount)
  values (a, emp, '390', 2099, 'annual', '0A', '2100-01-30', 'reviewed', 'to_pay', 63) returning id into d;
  k := gen_random_uuid();
  insert into public.tax_certificate_confirmation (id, certificate_id, owner_account_id, user_id, action, tax_return_id, company_id, expires_at) values (k, cert, a, yo, 'file', d, emp, now() + interval '5 minutes');
  perform pg_temp.dice(format('select public.conta_impuesto_envio_preparar(%L, %L, %L)', d, yo, k), 'El año 2099 no ha terminado%', '5a');
  update public.tax_return set fiscal_year = 2026, due_date = '2027-02-01' where id = d;
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source) values (d, a, emp, '05', 300, '{}'), (d, a, emp, '06', 63, '{}'), (d, a, emp, '86', 63, '{}');
  x := public.conta_impuesto_envio_preparar(d, yo, k);
  if x->>'modelo' <> '390' or x->>'periodo' <> '0A' or (x->>'ejercicio')::int <> 2026 or (x#>>'{casillas,86}')::numeric <> 63 then raise exception 'PRUEBA 130/131/390 · 5b: los datos del 390: %', x - 'nif'; end if;
end $$;

-- 6 · Un usuario de otra cuenta no crea la declaración, y nadie más que el servidor manda.
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare v1 text; v2 text; begin
  begin perform public.conta_modelo_envio_declaracion('c0e20000-0000-4000-8000-0000000000e3', '130', 2026, 4, '{}', 'N'); exception when others then v1 := sqlerrm; end;
  begin perform public._conta_impuesto_envio_en_marcha(gen_random_uuid()); exception when others then v2 := sqlstate; end;
  if v1 is distinct from 'Esa empresa no está.' or v2 is distinct from '42501' then raise exception 'PRUEBA 130/131/390 · 6: contestan % y %.', v1, v2; end if;
end $$;
reset role;

-- 7 · La vuelta atrás: fuera lo nuevo y las tres funciones como estaban.
\i supabase/vuelta-atras/20270101T1830_9i78xd_envio_130_131_390.down.sql
do $$ begin
  if to_regprocedure('public.conta_modelo_envio_declaracion(uuid,text,integer,integer,jsonb,text,text,jsonb)') is not null or to_regprocedure('public._conta_modelo_envio_guarda()') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_modelo_fraccionado' and column_name in ('envio_detalle', 'envios'))
     or pg_get_functiondef('public.conta_impuesto_envio_preparar(uuid,uuid,uuid)'::regprocedure) like '%envio_detalle%' or pg_get_functiondef('public.conta_impuesto_presentada(uuid,uuid,uuid,text,text,text,timestamptz,jsonb)'::regprocedure) like '%conta_modelo_fraccionado%' then
    raise exception 'PRUEBA 130/131/390 · 7: la vuelta atrás no lo deja como estaba.'; end if;
  raise notice 'PRUEBA 130/131/390: comprobaciones en verde';
end $$;
rollback;
