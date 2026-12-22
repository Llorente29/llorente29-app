-- supabase/staging/sql/20261222_wncd1m_cn5a_cuadre_sociedad_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de la 20261222T2000, la 2100 y la 2200 (CN5a · el cuadre de cada noche, también para las facturas emitidas de una
-- sociedad), con \i dentro de la transacción y ROLLBACK: staging no cambia. En la gestoría del núcleo (semilla K02), todo inventado (T11).
--   1. Qué sociedades: plan general, encendida y que emite desde Sumied; ni la que no, ni una de pruebas. En pausa, también.
--   2. El lado de Sumied: la nacida en Sumied con su documento de ERP10, la traída con el suyo, la rectificativa en negativo, la que no
--      tiene su asiento validado, el asiento traído que no está en el libro; el borrador, no. NIF: el de la factura y, si no, el de la ficha.
--   3. La pasada por meses: se guardan, se leen, el de otra noche se tira, y cerrar guarda la noche, pone el n.º y los borra.
--   4. El correo: no sale con la sociedad sin cuadrar; sale una vez, con sus números y el recuento; en la última vuelta dice que no llegó.
--   5. Una noche sin diferencias no manda nada, y resuelve las de antes.
--   6. Lo nuevo es solo del servicio, y la vuelta atrás deja el correo como estaba.
-- sin usuario: todo lo nuevo es solo del servicio, y el punto 6 comprueba que authenticated no lo puede ejecutar ni leer.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CN5a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
-- El correo como está antes de esta migración (en staging puede ser ya el nuevo, si se aplicó: entonces, el de su respaldo).
create temp table cn5a_antes as
  select coalesce((select huella from public.funcion_respaldo where migracion = '20261222T2000_wncd1m_cn5a_cuadre_sociedad'),
                  md5(pg_get_functiondef('public.conta_erp10_cuadre_avisar(date, boolean)'::regprocedure))) as huella;
\i supabase/migrations/20261222T2000_wncd1m_cn5a_cuadre_sociedad.sql
\i supabase/migrations/20261222T2000_wncd1m_cn5a_cuadre_sociedad.sql
\i supabase/migrations/20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa.sql
\i supabase/migrations/20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa.sql
\i supabase/migrations/20261222T2200_wncd1m_cn5a_sin_libro_sin_477.sql
\i supabase/migrations/20261222T2200_wncd1m_cn5a_sin_libro_sin_477.sql

do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2';
  otra constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; n constant date := '2026-12-11'; n2 date;
  v_y uuid; v_430 uuid; v_705 uuid; v_477 uuid; v_21 uuid; r record; v jsonb; x jsonb; m text; k integer;
begin
  select id into v_y from public.fiscal_year where company_id = emp and date '2026-12-04' between starts_on and ends_on;
  select id into v_21 from public.tax_rate where code = 'iva_general';
  if v_y is null or v_21 is null then raise exception 'PRUEBA CN5a · 0: falta el ejercicio 2026 del núcleo (semilla K02) o el IVA general.'; end if;

  -- 1 · Qué sociedades. Todo lo demás, apagado hasta el rollback.
  update public.conta_erp10_salida_empresa set encendida = false where company_id <> emp;
  delete from public.conta_erp10_cuadre where company_id in (emp, otra);
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, cambiado_por_nombre)
  values (emp, a, true, '99901', 8, '2026-11-01', 'prueba CN5a'), (otra, a, true, '99902', 8, '2026-11-01', 'prueba CN5a')
  on conflict (company_id) do update set encendida = true, codigo_erp10 = excluded.codigo_erp10;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id in (emp, otra);
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo) values (emp, a, 'plan_general')
  on conflict (company_id) do update set modo = 'plan_general';
  delete from public.conta_erp10_libro_ingresos where company_id = otra;
  delete from public.conta_erp10_envio where company_id = emp;

  insert into public.party (id, account_id, name, tax_id) values ('c5a00000-0000-4000-8000-0000000000b1', a, 'Cliente de Prueba CN5a, S.L.', 'CN5A00000');
  v_430 := public._conta_cobro_cuenta(emp, '43000395', 'Cliente de Prueba CN5a, S.L.', 'prueba CN5a');
  v_705 := public._conta_cobro_cuenta(emp, '70500000', 'Prestaciones de servicios', 'prueba CN5a');
  v_477 := public._conta_cobro_cuenta(emp, '47700021', 'IVA repercutido', 'prueba CN5a');
  -- n: 1 nacida en Sumied · 2 traída · 3 rectificativa · 4 sin su asiento validado · 5 traída fuera del libro · 6 borrador
  for r in select * from (values (1, 'validado', 100, null), (2, 'validado', 200, '77'), (3, 'validado', -50, null), (4, 'propuesto', 30, null), (5, 'validado', 40, '78')) t(n, estado, base, doc) loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, document_date, document_ref, concept, source_type, status, confidence, reason,
                                      external_program, external_year, external_series, external_number)
    values (('c5a00000-0000-4000-8000-0000000000e' || r.n)::uuid, a, emp, v_y, 1, '2026-12-04', '2026-12-04', 'CN5/' || r.n, 'CN5/' || r.n,
            case when r.doc is null then 'customer_invoice' else 'migrated' end, 'propuesto', 'seguro', 'Prueba CN5a',
            case when r.doc is not null then 'erp10' end, case when r.doc is not null then '2026' end, case when r.doc is not null then '1' end, r.doc);
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, tax_rate_id, tax_base, vat_book) values
      (a, emp, ('c5a00000-0000-4000-8000-0000000000e' || r.n)::uuid, 1, v_430, greatest(r.base * 1.21, 0), greatest(-r.base * 1.21, 0), 'CN5/' || r.n, null, null, null),
      (a, emp, ('c5a00000-0000-4000-8000-0000000000e' || r.n)::uuid, 2, v_705, greatest(-r.base, 0), greatest(r.base, 0), 'CN5/' || r.n, null, null, null),
      -- La base de la rectificativa va sin signo, como la escribe Sumied.
      (a, emp, ('c5a00000-0000-4000-8000-0000000000e' || r.n)::uuid, 3, v_477, greatest(-r.base * 0.21, 0), greatest(r.base * 0.21, 0), 'CN5/' || r.n,
       case when r.n <> 5 then v_21 end, case when r.n <> 5 then abs(r.base) end, case when r.n <> 5 then 'issued' end);
    if r.n <> 5 then
      insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, customer, base, tax, total, entry_id, pdf_path, corrects_id, correction_kind)
      values (('c5a00000-0000-4000-8000-0000000000c' || r.n)::uuid, a, emp, 'emitida', case when r.n = 3 then 'rectificativa' else 'factura' end, case when r.n = 2 then 'traida' else 'automatica' end,
              'CN5', 2026, r.n, 'CN5/' || r.n, '2026-12-04', 'c5a00000-0000-4000-8000-0000000000b1', case when r.n = 2 then '{"nif": "B11111111"}'::jsonb else '{"nif": " "}'::jsonb end,
              r.base, r.base * 0.21, r.base * 1.21, ('c5a00000-0000-4000-8000-0000000000e' || r.n)::uuid, 'prueba-cn5a/' || r.n || '.pdf',
              case when r.n = 3 then 'c5a00000-0000-4000-8000-0000000000c1'::uuid end, case when r.n = 3 then 'importes' end);
    end if;
    if r.estado = 'validado' then update public.journal_entry set status = 'validado', number = 990000 + r.n, validated_at = now(), hash = 'prueba-cn5a-' || r.n, chain_seq = 990000 + r.n where id = ('c5a00000-0000-4000-8000-0000000000e' || r.n)::uuid; end if;
  end loop;
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, issue_date, party_id, base, tax, total)
  values ('c5a00000-0000-4000-8000-0000000000c6', a, emp, 'borrador', 'factura', 'automatica', 'CN5', '2026-12-04', 'c5a00000-0000-4000-8000-0000000000b1', 10, 2.1, 12.1);
  -- 7 · Exenta: el libro va en el apunte de la venta, sin 477. 8 · Rectificativa de solo datos, sin asiento a propósito: no cuenta.
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, document_date, document_ref, concept, source_type, status, confidence, reason)
  values ('c5a00000-0000-4000-8000-0000000000e7', a, emp, v_y, 1, '2026-12-04', '2026-12-04', 'CN5/7', 'CN5/7', 'customer_invoice', 'propuesto', 'seguro', 'Prueba CN5a');
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept, tax_rate_id, tax_base, vat_book) values
    (a, emp, 'c5a00000-0000-4000-8000-0000000000e7', 1, v_430, 100, 0, 'CN5/7', null, null, null),
    (a, emp, 'c5a00000-0000-4000-8000-0000000000e7', 2, v_705, 0, 100, 'CN5/7', (select t.id from public.tax_rate t where t.treatment = 'exempt' order by t.code limit 1), 100, 'issued');
  insert into public.customer_invoice (id, account_id, company_id, status, doc_type, origin, series_code, fiscal_year, number, number_text, issue_date, party_id, base, tax, total, entry_id, corrects_id, correction_kind) values
    ('c5a00000-0000-4000-8000-0000000000c7', a, emp, 'emitida', 'factura', 'automatica', 'CN5', 2026, 7, 'CN5/7', '2026-12-04', 'c5a00000-0000-4000-8000-0000000000b1', 100, 0, 100, 'c5a00000-0000-4000-8000-0000000000e7', null, null),
    ('c5a00000-0000-4000-8000-0000000000c8', a, emp, 'emitida', 'rectificativa', 'automatica', 'CN5', 2026, 8, 'CN5/8', '2026-12-04', 'c5a00000-0000-4000-8000-0000000000b1', 0, 0, 0, null, 'c5a00000-0000-4000-8000-0000000000c1', 'datos');
  update public.journal_entry set status = 'validado', number = 990007, validated_at = now(), hash = 'prueba-cn5a-7', chain_seq = 990007 where id = 'c5a00000-0000-4000-8000-0000000000e7';
  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, erp10_ejercicio, erp10_serie, erp10_documento)
  values (a, emp, 'c5a00000-0000-4000-8000-0000000000e1', 'emitida', 'en_erp10', '2026', '1', 901);

  if not public.conta_erp10_cuadre_es_sociedad(emp) or public.conta_erp10_cuadre_es_sociedad(otra) then raise exception 'PRUEBA CN5a · 1: solo la de plan general que emite.'; end if;
  update public.conta_erp10_salida_empresa set es_pruebas = true where company_id = emp;
  if public.conta_erp10_cuadre_es_sociedad(emp) then raise exception 'PRUEBA CN5a · 1: una de pruebas no se cuadra.'; end if;
  update public.conta_erp10_salida_empresa set es_pruebas = false where company_id = emp;
  if (select array_agg(company_id) from public.conta_erp10_cuadre_sociedades_pendientes(n)) is distinct from array[emp] then raise exception 'PRUEBA CN5a · 1: pendiente, solo ella.'; end if;
  -- En pausa se sigue cuadrando (ha metido una factura hace poco); parada desde hace más de 60 días, ya no.
  update public.conta_erp10_salida_empresa set encendida = false where company_id = emp;
  if not public.conta_erp10_cuadre_es_sociedad(emp) or not exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes(n)) then raise exception 'PRUEBA CN5a · 1: en pausa se sigue cuadrando.'; end if;
  delete from public.conta_erp10_cuadre_reserva where company_id = emp;
  if public.conta_erp10_cuadre_sociedad_reservar(emp) ->> 'company_id' <> emp::text or public.conta_erp10_cuadre_sociedad_reservar(emp) is not null
     or public.conta_erp10_cuadre_sociedad_reservar(otra) is not null then raise exception 'PRUEBA CN5a · 1: se reserva en pausa, una vez, y solo una sociedad.'; end if;
  perform public.conta_erp10_cuadre_liberar(emp);
  update public.conta_erp10_envio set creado_en = now() - interval '61 days' where company_id = emp;
  if public.conta_erp10_cuadre_es_sociedad(emp) then raise exception 'PRUEBA CN5a · 1: parada desde hace dos meses, ya no se cuadra.'; end if;
  update public.conta_erp10_envio set creado_en = now() where company_id = emp;
  raise notice 'PRUEBA CN5a · 1 OK';

  -- 2 · El lado de Sumied
  -- Traídas sin libro y sin 477: la 79, exenta, cuenta (cliente y venta); la 80, un cobro (cliente y banco), no.
  for r in select * from (values (9, '79', v_430, v_705), (10, '80', public._conta_cobro_cuenta(emp, '57200395', 'Banco', 'prueba CN5a'), v_430)) t(n, doc, d, h) loop
    insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, entry_date, document_date, document_ref, concept, source_type, status, confidence, reason,
                                      external_program, external_year, external_series, external_number)
    values (('c5a00000-0000-4000-8000-0000000001' || lpad(r.n::text, 2, '0'))::uuid, a, emp, v_y, 1, '2026-12-04', '2026-12-04', 'CN5/' || r.n, 'CN5/' || r.n, 'migrated', 'propuesto', 'seguro', 'Prueba CN5a',
            'erp10', '2026', '1', r.doc);
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit, concept) values
      (a, emp, ('c5a00000-0000-4000-8000-0000000001' || lpad(r.n::text, 2, '0'))::uuid, 1, r.d, 60, 0, 'CN5/' || r.n),
      (a, emp, ('c5a00000-0000-4000-8000-0000000001' || lpad(r.n::text, 2, '0'))::uuid, 2, r.h, 0, 60, 'CN5/' || r.n);
    update public.journal_entry set status = 'validado', number = 990000 + r.n, validated_at = now(), hash = 'prueba-cn5a-' || r.n, chain_seq = 990000 + r.n where id = ('c5a00000-0000-4000-8000-0000000001' || lpad(r.n::text, 2, '0'))::uuid;
  end loop;
  v := public.conta_erp10_cuadre_sociedad_emitidas(emp, '2026-12-04', '2026-12-04');
  create temp table cn5a_lado on commit drop as select e as x from jsonb_array_elements(v) e where e ->> 'factura' like 'CN5/%' or (e ->> 'documento') in ('78', '79', '80');
  if (select count(*) from cn5a_lado) <> 7 then raise exception 'PRUEBA CN5a · 2: siete, y salen %: %', (select count(*) from cn5a_lado), (select jsonb_agg(c.x) from cn5a_lado c); end if;
  select c.x into x from cn5a_lado c where c.x ->> 'factura' = 'CN5/1';
  if x ->> 'documento' <> '901' or x ->> 'ejercicio' <> '2026' or x ->> 'serie' <> '1' or x ->> 'total' <> '12100' or x ->> 'nif' <> 'CN5A00000' or x ->> 'origen' <> 'sumied'
     or x -> 'tramos' <> '[{"base": 10000, "tipo": 21.00, "cuota": 2100}]'::jsonb or x ->> 'entroEn' is null then raise exception 'PRUEBA CN5a · 2: la nacida en Sumied: %', x; end if;
  select c.x into x from cn5a_lado c where c.x ->> 'factura' = 'CN5/2';
  if x ->> 'documento' <> '77' or x ->> 'nif' <> 'B11111111' or x ->> 'origen' <> 'erp10' then raise exception 'PRUEBA CN5a · 2: la traída: %', x; end if;
  select c.x into x from cn5a_lado c where c.x ->> 'factura' = 'CN5/3';
  if x ->> 'total' <> '-6050' or x -> 'tramos' <> '[{"base": -5000, "tipo": 21.00, "cuota": -1050}]'::jsonb or x ->> 'documento' is not null then raise exception 'PRUEBA CN5a · 2: la rectificativa: %', x; end if;
  select c.x into x from cn5a_lado c where c.x ->> 'factura' = 'CN5/4';
  if not coalesce((x ->> 'sinAsiento')::boolean, false) then raise exception 'PRUEBA CN5a · 2: la que no tiene su asiento validado: %', x; end if;
  select c.x into x from cn5a_lado c where c.x ->> 'documento' = '78';
  if not coalesce((x ->> 'fueraDelLibro')::boolean, false) then raise exception 'PRUEBA CN5a · 2: la que está fuera del libro: %', x; end if;
  select c.x into x from cn5a_lado c where c.x ->> 'documento' = '79';
  if x is null or not coalesce((x ->> 'fueraDelLibro')::boolean, false) then raise exception 'PRUEBA CN5a · 2: la exenta que está fuera del libro: %', x; end if;
  select c.x into x from cn5a_lado c where c.x ->> 'factura' = 'CN5/7';
  if x -> 'tramos' <> '[{"base": 10000, "tipo": 0.00, "cuota": 0}]'::jsonb or x ->> 'total' <> '10000' then raise exception 'PRUEBA CN5a · 2: la exenta no lleva cuota: %', x; end if;
  raise notice 'PRUEBA CN5a · 2 OK';

  -- 3 · La pasada por meses
  perform public.conta_erp10_cuadre_sociedad_mes_guardar(emp, 'noche', n - 1, '{"desde": "2026-11-01", "vieja": true}');
  perform public.conta_erp10_cuadre_sociedad_mes_guardar(emp, 'noche', n, '{"desde": "2026-12-01"}');
  perform public.conta_erp10_cuadre_sociedad_mes_guardar(emp, 'noche', n, '{"desde": "2026-11-01"}');
  perform public.conta_erp10_cuadre_sociedad_mes_guardar(emp, 'noche', n, '{"desde": "2026-11-01", "otra_vez": true}');
  v := public.conta_erp10_cuadre_sociedad_meses(emp, 'noche', n);
  if v <> '[{"desde": "2026-11-01", "otra_vez": true}, {"desde": "2026-12-01"}]'::jsonb then raise exception 'PRUEBA CN5a · 3: dos meses, en orden y sin los de otra noche: %', v; end if;

  -- «Cuadrar ahora» empieza de cero: lo leído antes de pulsar no vale.
  perform public.conta_erp10_cuadre_sociedad_mes_guardar(emp, 'ahora', n, '{"desde": "2026-12-01"}');
  if jsonb_array_length(public.conta_erp10_cuadre_sociedad_meses(emp, 'ahora', n)) <> 1 or public.conta_erp10_cuadre_sociedad_meses(emp, 'ahora', n, true) <> '[]'::jsonb
     or jsonb_array_length(public.conta_erp10_cuadre_sociedad_meses(emp, 'noche', n)) <> 2 then raise exception 'PRUEBA CN5a · 3: una pasada nueva de «ahora» tira lo suyo, y nada de la noche.'; end if;

  -- 4 · El correo no sale con ella sin cuadrar, y en la última vuelta lo dice.
  v := public.conta_erp10_cuadre_avisar(n);
  if (v ->> 'enviado')::boolean or v ->> 'motivo' <> 'faltan empresas por cuadrar' then raise exception 'PRUEBA CN5a · 4: el correo espera a la sociedad: %', v; end if;
  v := public.conta_erp10_cuadre_avisar(n, true);
  if (v ->> 'no_se_pudo')::int <> 1 or not (v ->> 'enviado')::boolean then raise exception 'PRUEBA CN5a · 4: en la última vuelta dice que no se llegó: %', v; end if;
  delete from public.system_alert_queue where debounce_kind = 'cuadre_erp10-2026-12-11';

  perform public.conta_erp10_cuadre_sociedad_cerrar(
    jsonb_build_object('company_id', emp, 'noche', n, 'origen', 'noche', 'estado', 'no_cuadra', 'ejercicios', '[2026]'::jsonb, 'niveles', '[1]'::jsonb, 'libros', '["emitida"]'::jsonb,
                       'recuentos', '{"emitida.sumied": 4, "emitida.erp10": 3}'::jsonb),
    (select jsonb_agg(jsonb_build_object('nivel', 1, 'libro', 'emitida', 'ejercicio', 2026, 'periodo', '4T', 'clave', 'soc|' || t.f, 'campo', t.c, 'factura', t.f, 'gravedad', 3))
       from (values ('CN5/3', 'solo_sumied'), ('CN5/4', 'sin_asiento'), ('CN5/8', 'solo_erp10'), ('CN5/9', 'distinta')) t(f, c)));
  if exists (select 1 from public.conta_erp10_cuadre_sociedad_mes where company_id = emp) then raise exception 'PRUEBA CN5a · 3: cerrar borra los meses leídos.'; end if;
  select count(*) into k from public.conta_erp10_cuadre_diferencia where company_id = emp and resuelta_en is null and factura like 'CN5/%';
  if k <> 4 then raise exception 'PRUEBA CN5a · 3: cuatro diferencias con su n.º, y hay %.', k; end if;
  if exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes(n)) then raise exception 'PRUEBA CN5a · 3: cerrada, ya no está pendiente.'; end if;
  raise notice 'PRUEBA CN5a · 3 OK';
  v := public.conta_erp10_cuadre_avisar(n);
  if not (v ->> 'enviado')::boolean or (v ->> 'facturas_sociedad')::int <> 4 or (v ->> 'con_diferencias')::int <> 0 then raise exception 'PRUEBA CN5a · 4: el correo sale con cuatro facturas: %', v; end if;
  select subject || E'\n' || message into m from public.system_alert_queue where kind = 'cuadre_erp10' and debounce_kind = 'cuadre_erp10-2026-12-11';
  if position('4 facturas emitidas de sociedades no cuadran' in m) = 0 or position('No están en ERP10: 1 (CN5/3)' in m) = 0 or position('Están en ERP10 y no en Sumied: 1 (CN5/8)' in m) = 0
     or position('No coinciden: 1 (CN5/9)' in m) = 0 then raise exception 'PRUEBA CN5a · 4: el texto del correo: %', m; end if;
  if (public.conta_erp10_cuadre_avisar(n) ->> 'enviado')::boolean then raise exception 'PRUEBA CN5a · 4: un correo por noche.'; end if;
  raise notice 'PRUEBA CN5a · 4 OK';

  -- 5 · La noche siguiente cuadra: se resuelven y no hay correo.
  perform public.conta_erp10_cuadre_sociedad_cerrar(
    jsonb_build_object('company_id', emp, 'noche', n + 1, 'origen', 'noche', 'estado', 'cuadra', 'ejercicios', '[2026]'::jsonb, 'niveles', '[1]'::jsonb, 'libros', '["emitida"]'::jsonb,
                       'recuentos', '{"emitida.sumied": 4, "emitida.erp10": 4}'::jsonb), '[]'::jsonb);
  if exists (select 1 from public.conta_erp10_cuadre_diferencia where company_id = emp and resuelta_en is null) then raise exception 'PRUEBA CN5a · 5: lo que ya cuadra se resuelve.'; end if;
  v := public.conta_erp10_cuadre_avisar(n + 1);
  if (v ->> 'enviado')::boolean or v ->> 'motivo' <> 'todo cuadra' then raise exception 'PRUEBA CN5a · 5: sin diferencias no hay correo: %', v; end if;
  -- La que acaba de caer no se despierta otra vez seguida, y sigue pendiente (el correo la espera). Sin pg_net en local, despertarla fallaría.
  n2 := (now() at time zone 'Europe/Madrid')::date;
  perform public.conta_erp10_cuadre_guardar(jsonb_build_object('company_id', emp, 'noche', n2, 'origen', 'noche', 'estado', 'no_se_pudo', 'motivo', 'ERP10 no contesta', 'intento', 1), '[]'::jsonb);
  if not exists (select 1 from public.conta_erp10_cuadre_sociedades_pendientes(n2) where intentos = 1) then raise exception 'PRUEBA CN5a · 5: la que cae se reintenta.'; end if;
  perform public.conta_erp10_cuadre_sociedad_despertar();
  raise notice 'PRUEBA CN5a · 5 OK';

  -- 6 · Solo el servicio
  select string_agg(p.oid::regprocedure::text, ', ') into m from pg_proc p where p.pronamespace = 'public'::regnamespace
     and (p.proname like 'conta_erp10_cuadre_sociedad%' or p.proname = 'conta_erp10_cuadre_es_sociedad')
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  if m is not null or has_table_privilege('authenticated', 'public.conta_erp10_cuadre_sociedad_mes', 'select') then raise exception 'PRUEBA CN5a · 6: abierto a quien no debe: %', m; end if;
  raise notice 'PRUEBA CN5a · 6 OK';
end $$;

\i supabase/vuelta-atras/20261222T2200_wncd1m_cn5a_sin_libro_sin_477.down.sql
\i supabase/vuelta-atras/20261222T2100_wncd1m_cn5a_con_la_salida_en_pausa.down.sql
\i supabase/vuelta-atras/20261222T2000_wncd1m_cn5a_cuadre_sociedad.down.sql
do $$ begin
  if md5(pg_get_functiondef('public.conta_erp10_cuadre_avisar(date, boolean)'::regprocedure)) is distinct from (select huella from cn5a_antes)
     or to_regclass('public.conta_erp10_cuadre_sociedad_mes') is not null
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_cuadre_diferencia' and column_name = 'factura')
     or exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname like 'conta_erp10_cuadre_sociedad%') then
    raise exception 'PRUEBA CN5a · 6: la vuelta atrás tiene que dejar el correo como estaba y quitar lo nuevo.';
  end if;
  raise notice 'PRUEBA CN5a: comprobaciones en verde';
end $$;
rollback;
