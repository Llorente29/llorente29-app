-- supabase/staging/sql/20261225_yg4p2r_rev3_tickets_a_cegid_prueba.sql
--
-- REV3 · Los tickets (I.V.A. al gasto) suben a Cegid solo con la llave encendida, y con los mismos frenos que las demás. Todo inventado, en ROLLBACK.
--   1. Apagada (como nace): sale la normal y el ticket no, y el aviso dice por qué, una vez.
--   2. Con fecha de mañana, sigue apagada. Encendida: salen los dos; el aviso ya no manda apuntarlo a mano y, pasado un día, insiste.
--   3. Encendida en otro despacho: aquí no sale. Con algo parecido en Cegid, tampoco. La de antes del 01/10/2026 y la de «sin ROI» no cambian.
--   4. Quién la puede llamar. Y la vuelta atrás.
-- sin usuario: son funciones solo del servicio (las llama el cron).
\set ON_ERROR_STOP 1
begin;
set local statement_timeout = '120s';
\i supabase/migrations/20261225T0300_yg4p2r_rev3_tickets_a_cegid.sql
\i supabase/migrations/20261225T0300_yg4p2r_rev3_tickets_a_cegid.sql

create function pg_temp.salen(p_emp uuid) returns text language sql as $f$
  select coalesce(string_agg(si.invoice_number, ',' order by si.invoice_number), 'nada') from public.conta_erp10_recibidas_pendientes(50) p join public.supplier_invoice si on si.id = p.invoice_id where p.company_id = p_emp $f$;

do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); act uuid := gen_random_uuid(); prov uuid := gen_random_uuid(); n uuid := gen_random_uuid(); t uuid := gen_random_uuid();
  f uuid; k int := 0; r record;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.connector (code, name) select 'erp10', 'ERP10' where not exists (select 1 from public.connector where code = 'erp10');
  insert into public.conta_grupo_estimacion (tipo, codigo, descripcion, tipo_oficial, casilla_130) values ('gastos', '15', 'SUMINISTROS', '15', '02') on conflict do nothing;
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'rev3-' || left(a::text, 8)), (b, 'Otro despacho inventado', 'rev3-' || left(b::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id) values (c, a, 'Inventada Prueba Rev', 'B00000001');
  insert into public.company_tax_profile (company_id, account_id, tax_regime) values (c, a, 'directa_simplificada');
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, started_on, erp10_number) values (act, a, c, 'professional', 'ACTIVIDAD DE PRUEBA', true, '2020-01-01', 1);
  insert into public.supplier (id, account_id, name, tax_id) values (prov, a, 'Bar Inventado SL', 'B99999995');
  foreach f in array array[n, t] loop
    k := k + 1;
    insert into public.supplier_invoice (id, account_id, company_id, supplier_id, doc_kind, invoice_number, invoice_date, status, source, tax_base_total, tax_total, grand_total, vat_non_deductible, vat_non_deductible_reason)
    values (f, a, c, prov, 'invoice', case k when 1 then 'NORMAL-1' else 'TICKET-1' end, '2026-12-05'::date + k, 'aprobada', 'ocr', 50 * k, 10.5 * k, 60.5 * k, k = 2, case when k = 2 then 'ticket_sin_nif' end);
    insert into public.supplier_invoice_tax (account_id, supplier_invoice_id, vat_pct, base, vat_amount, import_position) values (a, f, 21, 50 * k, 10.5 * k, 1);
    insert into public.conta_estimacion_grupo (account_id, company_id, documento, documento_id, actividad_id, grupo, numero) values (a, c, 'recibida', f, act, '15', k);
  end loop;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, recibidas_solas) values (c, a, true, '9001', 8, '2026-10-01', true);
  insert into public.conta_erp10_libro_ingresos (company_id, account_id, modo, actividad) values (c, a, 'libro_ingresos', 1);
  insert into public.conta_erp10_traida_libros (company_id, account_id, ultima_bien_en, entera_en) values (c, a, now(), now()) on conflict (company_id) do update set ultima_bien_en = now(), entera_en = now();
  insert into public.account_connector (account_id, connector_id, scope, company_id, status, external_account_id) select a, x.id, 'company', c, 'connected', '9001' from public.connector x where x.code = 'erp10';
  set local session_replication_role = replica;
  update public.supplier_invoice set updated_at = now() - interval '3 hours' where company_id = c; update public.conta_estimacion_grupo set cambiado_en = now() - interval '3 hours' where company_id = c;
  set local session_replication_role = origin;
  if public._conta_iva_al_gasto(t) is distinct from 21 or public._conta_iva_al_gasto(n) is not null then raise exception 'REV3 · 0: el ticket no lleva su I.V.A. al gasto'; end if;

  -- 1 · Apagada, sin fila y con la fila vacía.
  if pg_temp.salen(c) <> 'NORMAL-1' then raise exception 'REV3 · 1: sin llave saldrían %', pg_temp.salen(c); end if;
  insert into public.conta_erp10_traida_libros_cuenta (account_id, modo) values (a, 'encendido');
  if pg_temp.salen(c) <> 'NORMAL-1' then raise exception 'REV3 · 1: apagada saldrían %', pg_temp.salen(c); end if;
  select * into r from public._conta_erp10_gastos_sin_entrar() q where q.doc_id = t;
  if r.porque !~ 'el IVA en el 19' or r.insiste is distinct from false then raise exception 'REV3 · 1: el aviso dice % (insiste %)', r.porque, r.insiste; end if;
  -- … uno que se quedó a medias pudo entrar en Cegid: no se manda apuntar a mano.
  insert into public.conta_erp10_recibida_cola (invoice_id, account_id, company_id, estado, ultimo_error) values (t, a, c, 'fallo', 'Ha entrado en ERP10 y no ha quedado apuntada en Sumied.');
  select * into r from public._conta_erp10_gastos_sin_entrar() q where q.doc_id = t;
  if r.porque !~ '^Ha entrado en ERP10' or pg_temp.salen(c) <> 'NORMAL-1' then raise exception 'REV3 · 1: el que se quedó a medias dice %', r.porque; end if;
  delete from public.conta_erp10_recibida_cola where invoice_id = t;

  -- 2 · La fecha de mañana aún no; la de ahora, sí.
  update public.conta_erp10_traida_libros_cuenta set iva_gasto_sube_en = now() + interval '1 day' where account_id = a;
  if pg_temp.salen(c) <> 'NORMAL-1' then raise exception 'REV3 · 2: con la fecha de mañana saldrían %', pg_temp.salen(c); end if;
  update public.conta_erp10_traida_libros_cuenta set iva_gasto_sube_en = now() where account_id = a;
  if pg_temp.salen(c) <> 'NORMAL-1,TICKET-1' then raise exception 'REV3 · 2: encendida saldrían %', pg_temp.salen(c); end if;
  select * into r from public._conta_erp10_gastos_sin_entrar() q where q.doc_id = t;
  if r.porque <> 'sigue en la cola de salida' or r.insiste is distinct from false then raise exception 'REV3 · 2: recién encendida dice % (insiste %)', r.porque, r.insiste; end if;
  update public.conta_erp10_traida_libros_cuenta set iva_gasto_sube_en = now() - interval '2 days' where account_id = a;
  if not (select q.insiste from public._conta_erp10_gastos_sin_entrar() q where q.doc_id = t) then raise exception 'REV3 · 2: atascado dos días y no insiste'; end if;
  if not (select q.insiste from public._conta_erp10_gastos_sin_entrar() q where q.doc_id = n) then raise exception 'REV3 · 2: la normal ya no insiste'; end if;
  update public.conta_erp10_salida_empresa set recibidas_solas = false where company_id = c;
  if pg_temp.salen(c) <> 'nada' or (select bool_or(q.insiste) from public._conta_erp10_gastos_sin_entrar() q where q.doc_id in (n, t)) then raise exception 'REV3 · 2: con la salida apagada sale o insiste'; end if;
  update public.conta_erp10_salida_empresa set recibidas_solas = true where company_id = c;

  -- 3 · La llave es de cada despacho, y los frenos, los de siempre.
  update public.conta_erp10_traida_libros_cuenta set iva_gasto_sube_en = null where account_id = a;
  insert into public.conta_erp10_traida_libros_cuenta (account_id, modo, iva_gasto_sube_en) values (b, 'encendido', now() - interval '2 days');
  if pg_temp.salen(c) <> 'NORMAL-1' then raise exception 'REV3 · 3: la llave de otro despacho lo saca'; end if;
  update public.conta_erp10_traida_libros_cuenta set iva_gasto_sube_en = now() where account_id = a;
  insert into public.conta_erp10_traida_libros_doc (company_id, account_id, clave, tipo, numero, fecha, factura, importe, estado) values (c, a, 'recibida|2026|1|88', 'recibida', '88', '2026-12-07', 'ET-1', 121, 'retenido');
  if pg_temp.salen(c) <> 'NORMAL-1' then raise exception 'REV3 · 3: con una igual en Cegid saldrían %', pg_temp.salen(c); end if;
  delete from public.conta_erp10_traida_libros_doc where company_id = c;
  update public.conta_erp10_traida_libros set ultima_bien_en = now() - interval '5 hours' where company_id = c;
  if pg_temp.salen(c) <> 'nada' then raise exception 'REV3 · 3: sin Cegid recién leído saldrían %', pg_temp.salen(c); end if;
  update public.conta_erp10_traida_libros set ultima_bien_en = now() where company_id = c;
  insert into public.conta_erp10_vinculo (account_id, company_id, modo, clase, doc_tabla, doc_id, origen, ejercicio, actividad, numero) values (a, c, 'estimacion', 'recibida', 'supplier_invoice', t, 'sumied', 2026, 1, 2);
  if pg_temp.salen(c) <> 'NORMAL-1' or exists (select 1 from public._conta_erp10_gastos_sin_entrar() q where q.doc_id = t) then raise exception 'REV3 · 3: ya está en Cegid y volvería a salir'; end if;

  -- 4 · Solo el servicio.
  if has_function_privilege('authenticated', 'public._conta_iva_gasto_sube_en(uuid)', 'execute') or has_function_privilege('anon', 'public._conta_iva_gasto_sube_en(uuid)', 'execute') then raise exception 'REV3 · 4: la app puede llamarla'; end if;
  raise notice 'REV3: la cola y el aviso, comprobados';
end $$;

-- La vuelta atrás las deja como estaban.
\i supabase/vuelta-atras/20261225T0300_yg4p2r_rev3_tickets_a_cegid.down.sql
do $$ begin
  if to_regprocedure('public._conta_iva_gasto_sube_en(uuid)') is not null or strpos(pg_get_functiondef('public.conta_erp10_recibidas_pendientes(integer)'::regprocedure), 'REV3') > 0
     or strpos(pg_get_functiondef('public._conta_erp10_gastos_sin_entrar(interval)'::regprocedure), 'REV3') > 0
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_erp10_traida_libros_cuenta' and column_name = 'iva_gasto_sube_en') then raise exception 'REV3: la vuelta atrás deja algo'; end if;
  perform count(*) from public.conta_erp10_recibidas_pendientes(1); perform count(*) from public._conta_erp10_gastos_sin_entrar();
  raise notice 'REV3: la vuelta atrás, comprobada';
end $$;
rollback;
