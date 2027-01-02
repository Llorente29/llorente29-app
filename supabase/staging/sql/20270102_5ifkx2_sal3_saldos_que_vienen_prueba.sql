-- supabase/staging/sql/20270102_5ifkx2_sal3_saldos_que_vienen_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T0730 (SAL3 · los saldos que vienen del año anterior) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado.
--   1 · La migración, dos veces, y su vuelta atrás. 2 · Con 2026 abierto, enero de 2027 empieza con sus saldos, al céntimo. 3 · La misma foto en cada paso del cierre:
--   propuesto, a medias, cerrado, reabierto y vuelto a cerrar. 4 · Con el cierre y la apertura traídos de Cegid, también. 5 · Dos años abiertos, y 2026 sin su apertura.
--   6 · Por local, permisos y el cierre en orden. 7 · Vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA SAL3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- 1 · La migración ────────────────────────────────────────────────────────────────────────────────────────────────────────
create temp table _f (firma text primary key, antes text);
insert into _f (firma) values ('public.conta_saldos_cuentas(uuid,date,date,boolean)'), ('public._conta_grupo_entre(uuid,uuid,date,date)'), ('public.conta_saldo_bancos(uuid,date)'),
  ('public.bank_saldos_cuentas(uuid,date,text[])'), ('public.bank_saldo_diario(uuid,date,text)'), ('public._bank_mes_estado(uuid,date)'), ('public.conta_informe_cliente(uuid,date,text)'),
  ('public._conta_informe_apuntes(uuid,date,date)'), ('public.conta_cierre_enlazar(uuid,uuid,uuid,uuid)');
\i supabase/migrations/20270102T0730_5ifkx2_sal3_saldos_que_vienen.sql
\i supabase/migrations/20270102T0730_5ifkx2_sal3_saldos_que_vienen.sql
\i supabase/vuelta-atras/20270102T0730_5ifkx2_sal3_saldos_que_vienen.down.sql
update _f set antes = md5(pg_get_functiondef(firma::regprocedure));
do $$ begin
  if exists (select 1 from pg_proc where proname in ('conta_saldos_que_vienen', '_conta_arranque', '_conta_asientos_de_cierre', '_conta_que_se_suma'))
     or exists (select 1 from _f where pg_get_functiondef(firma::regprocedure) ~ 'SAL3|_conta_que_se_suma') then raise exception 'PRUEBA SAL3 1: la vuelta atrás deja algo.'; end if;
end $$;
\i supabase/migrations/20270102T0730_5ifkx2_sal3_saldos_que_vienen.sql
set local session_replication_role = replica;

-- Norte (c1, con banco) y Sur (c2), del mismo grupo; Oeste (c3), con lo que llega de Cegid; Este (c4), con 2025 sin pasar a 2026 ───────────
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9a030000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba SAL3', 'prueba-sal3', now());
insert into public.accounts (id, name, slug) values (pg_temp.i('d0'), 'Ajena de Prueba SAL3', 'prueba-sal3-d');
insert into auth.users (id, email) values (pg_temp.i('e1'), 'jefa@prueba-sal3.example'), (pg_temp.i('e3'), 'fuera@prueba-sal3.example');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Jefa'), (pg_temp.i('e3'), pg_temp.i('d0'), 'admin', true, 'De fuera');
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Norte Inventada, S.L.', 'B00000011'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Sur Inventada, S.L.', 'B00000022'),
  (pg_temp.i('c3'), pg_temp.i('a0'), 'Oeste Inventada, S.L.', 'B00000033'), (pg_temp.i('c4'), pg_temp.i('a0'), 'Este Inventada, S.L.', 'B00000044');
insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
select c.account_id, c.id, a, (a || '-01-01')::date, (a || '-12-31')::date from public.company c, unnest(array['2025', '2026', '2027', '2028']) a where c.account_id = pg_temp.i('a0');
insert into public.party (id, account_id, name, tax_id) values (pg_temp.i('f1'), pg_temp.i('a0'), 'Sur Inventada, S.L.', 'B00000022');
insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source)
select pg_temp.i('a0'), c, 'general', x, left(x, 3), 'Cuenta ' || x, 'own', 'manual'
  from unnest(array[pg_temp.i('c1'), pg_temp.i('c2'), pg_temp.i('c3'), pg_temp.i('c4')]) c, unnest(array['10000000', '12900000', '40000001', '43000001', '57200001', '60000001', '70000001']) x;
insert into public.treasury_account (id, account_id, company_id, kind, name, iban) values (pg_temp.i('b1'), pg_temp.i('a0'), pg_temp.i('c1'), 'bank', 'Banco inventado', 'ES0000000000000000000000');
insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
select a.account_id, a.company_id, a.id, case a.code when '43000001' then 'customer' else 'bank_account' end, case a.code when '43000001' then pg_temp.i('f1') else pg_temp.i('b1') end::text, 'principal', 'manual'
  from public.company_account a where a.company_id = pg_temp.i('c1') and a.code in ('43000001', '57200001');
insert into public.locations (id, account_id, name) values (pg_temp.i('71'), pg_temp.i('a0'), 'Local inventado');
insert into public.conta_grupo_empresas (id, account_id, nombre) values (pg_temp.i('90'), pg_temp.i('a0'), 'Grupo de Prueba SAL3');
insert into public.conta_grupo_empresas_miembro (grupo_id, company_id) values (pg_temp.i('90'), pg_temp.i('c1')), (pg_temp.i('90'), pg_temp.i('c2'));

create temp sequence _n;
-- Un asiento: 'cuenta:debe:haber …'.
create function pg_temp.asi(e text, dia date, de text, est text, lineas text, cpt text default 'Prueba SAL3', rev uuid default null) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid(); x text; p int := 0; n int := case when est in ('validado', 'anulado') then nextval('_n') end;
begin
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, chain_seq, hash, reverses_entry_id, external_program, confidence, reason)
  select v, f.account_id, f.company_id, f.id, 1, n, dia, cpt, de, est, case when n is not null then now() end, n, n::text, rev, case when de = 'migrated' then 'inventado' end,
         case when est = 'propuesto' then 'seguro' end, case when est = 'propuesto' then 'Prueba' end
    from public.fiscal_year f where f.company_id = pg_temp.i(e) and dia between f.starts_on and f.ends_on;
  foreach x in array string_to_array(lineas, ' ') loop
    p := p + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
    select a.account_id, a.company_id, v, p, a.id, split_part(x, ':', 2)::numeric, split_part(x, ':', 3)::numeric from public.company_account a where a.company_id = pg_temp.i(e) and a.code = split_part(x, ':', 1);
  end loop;
  return v;
end $$;
create function pg_temp.validar(p uuid) returns void language sql as $$
  update public.journal_entry set status = 'validado', number = nextval('_n'), validated_at = now(), chain_seq = currval('_n'), hash = currval('_n')::text where id = p $$;
-- Como journal_entry_anular: el asiento anulado y su contraasiento, los dos en el libro.
create function pg_temp.anular(p uuid, dia date default null) returns void language plpgsql as $$
declare v uuid := gen_random_uuid(); n int := nextval('_n');
begin
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, chain_seq, hash, reverses_entry_id)
  select v, account_id, company_id, fiscal_year_id, 1, n, coalesce(dia, entry_date), 'Anula', 'reversal', 'validado', now(), n, n::text, id from public.journal_entry where id = p;
  insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit) select account_id, company_id, v, position, company_account_id, credit, debit from public.journal_line where entry_id = p;
  update public.journal_entry set status = 'anulado', voided_at = now(), voided_by_entry_id = v, void_reason = 'Prueba' where id = p;
end $$;
-- Los saldos de una empresa a un día, en una línea, sumando como el Balance (todo menos el cierre).
create function pg_temp.sal(e text, h date, b boolean default false) returns text language sql as $$
  select string_agg(code || ':' || s, ' ' order by code) from (
    select code, sum(inicial_debe - inicial_haber + apertura_debe - apertura_haber + periodo_debe - periodo_haber + regularizacion_debe - regularizacion_haber) s
      from public.conta_saldos_cuentas(pg_temp.i(e), date_trunc('month', h)::date, h, b) group by code) x where s <> 0 $$;
-- Todo lo que enseña Norte en enero de 2027, de una vez. Tiene que ser lo mismo en cada paso del cierre de 2026.
create function pg_temp.foto() returns jsonb language sql as $$
  select jsonb_build_object('dia1', pg_temp.sal('c1', '2027-01-01'), 'enero', pg_temp.sal('c1', '2027-01-31'), 'febrero', pg_temp.sal('c1', '2027-02-28'), 'abril', pg_temp.sal('c1', '2027-04-30'),
    'apertura', (select string_agg(code || ':' || apertura_debe - apertura_haber, ' ' order by code) from public.conta_saldos_cuentas(pg_temp.i('c1'), '2027-01-01', '2027-01-31') where apertura_debe <> apertura_haber),
    'entre', (select jsonb_agg(jsonb_build_object('code', code, 'apertura', apertura_debe - apertura_haber, 'periodo', periodo_debe - periodo_haber, 'otros', inicial_debe - inicial_haber + regularizacion_debe - regularizacion_haber, 'mezclados', mezclados) order by code) from public._conta_grupo_entre(pg_temp.i('90'), pg_temp.i('c1'), '2027-01-01', '2027-01-31') g),
    'bancos', (select jsonb_agg(to_jsonb(s) order by cuenta) from public.conta_saldo_bancos(pg_temp.i('c1'), '2027-01-31') s),
    'bank_cuentas', (select string_agg(cuenta || ':' || saldo, ' ' order by cuenta) from public.bank_saldos_cuentas(pg_temp.i('c1'), '2027-01-31', '{57,40,43}')),
    'diario', public.bank_saldo_diario(pg_temp.i('c1'), '2027-01-31', '57200001'),
    'mes', public._bank_mes_estado(pg_temp.i('b1'), '2027-01-01') -> 'saldo_libro', 'mes_dic', public._bank_mes_estado(pg_temp.i('b1'), '2026-12-01') -> 'saldo_libro',
    'informe', public.conta_informe_cliente(pg_temp.i('c1'), '2027-01-01', 'pymes') -> 'balance',
    'dic26_banco', public.bank_saldo_diario(pg_temp.i('c1'), '2026-12-31', '57200001'), 'dic26', pg_temp.sal('c1', '2026-12-31')) $$;
create function pg_temp.igual(paso text, va jsonb, esp jsonb) returns void language plpgsql as $$
declare k text;
begin
  for k in select jsonb_object_keys(esp) loop
    if va -> k is distinct from esp -> k then raise exception 'PRUEBA SAL3 % · «%» cambia: % y era %', paso, k, va -> k, esp -> k; end if;
  end loop;
end $$;

-- Norte: 2026 con su apertura, una venta a Sur, una compra y un cobro; y enero de 2027.
select pg_temp.asi('c1', '2026-01-01', 'opening', 'validado', '57200001:1000:0 10000000:0:1000');
select pg_temp.asi('c1', '2026-05-10', 'manual', 'validado', '43000001:300:0 70000001:0:300');
select pg_temp.asi('c1', '2026-06-10', 'manual', 'validado', '60000001:99.95:0 40000001:0:99.95');
select pg_temp.asi('c1', '2026-12-20', 'manual', 'validado', '57200001:200:0 43000001:0:200');
select pg_temp.asi('c1', '2027-01-10', 'manual', 'validado', '57200001:50:0 43000001:0:50');
select pg_temp.asi('c1', '2027-01-20', 'manual', 'validado', '43000001:10:0 70000001:0:10');

-- 2 · Con 2026 abierto ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- El banco, con su extracto de diciembre y el corte en enero: lo conciliado parte del saldo del banco de la víspera.
insert into public.bank_settings (account_id, company_id, cutover_date) values (pg_temp.i('a0'), pg_temp.i('c1'), '2027-01-01');
insert into public.bank_statement (account_id, company_id, treasury_account_id, source, format, period_from, period_to, opening_balance, closing_balance, movements_count, new_count, repeated_count, continuity, balanced)
  values (pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('b1'), 'fichero', 'n43', '2026-12-01', '2026-12-31', 1000, 1200, 1, 1, 0, 'primero', true);
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', pg_temp.i('e1'))::text, true);   -- conta_saldo_bancos pregunta quién mira
create temp table _foto as select pg_temp.foto() f;
do $$ declare f jsonb := (select _foto.f from _foto); begin
  if f ->> 'dic26' is distinct from '10000000:-1000.00 40000001:-99.95 43000001:100.00 57200001:1200.00 60000001:99.95 70000001:-300.00' then raise exception 'PRUEBA SAL3 2: diciembre: %', f ->> 'dic26'; end if;
  if f ->> 'dia1' is distinct from '10000000:-1000.00 12900000:-200.05 40000001:-99.95 43000001:100.00 57200001:1200.00' or f ->> 'apertura' is distinct from f ->> 'dia1' then raise exception 'PRUEBA SAL3 2: el día 1: %', f ->> 'dia1'; end if;
  if f ->> 'enero' is distinct from '10000000:-1000.00 12900000:-200.05 40000001:-99.95 43000001:60.00 57200001:1250.00 70000001:-10.00' or f ->> 'febrero' is distinct from f ->> 'enero' then raise exception 'PRUEBA SAL3 2: enero: %', f ->> 'enero'; end if;
  if (f ->> 'diario')::numeric <> 1250 or (f ->> 'mes')::numeric <> 1250 or f ->> 'bank_cuentas' <> '40000001:-99.95 43000001:60.00 57200001:1250.00' or (f #>> '{bancos,0,libro_validado}')::numeric <> 1250 then raise exception 'PRUEBA SAL3 2: el banco: %', f; end if;
  if jsonb_array_length(f -> 'entre') <> 2 or (f #>> '{entre,0,apertura}')::numeric <> 100 or (f #>> '{entre,0,periodo}')::numeric <> -40 then raise exception 'PRUEBA SAL3 2: lo de entre empresas: %', f -> 'entre'; end if;
  if (select string_agg(lado || ':' || m, ' ' order by lado) from (select l ->> 'lado' lado, max((l ->> 'actual')::numeric) m from jsonb_array_elements(f #> '{informe,lineas}') l group by 1) x) is distinct from 'activo:1310.00 pn_pasivo:1310.00' then
    raise exception 'PRUEBA SAL3 2: el Balance del informe no es 1.310 en los dos lados: %', (select string_agg(distinct l ->> 'lado' || ':' || (l ->> 'actual'), ' ') from jsonb_array_elements(f #> '{informe,lineas}') l); end if;
  raise notice 'PRUEBA SAL3 · 2: enero de 2027 empieza con los saldos de 2026 y suma 0';
end $$;

-- 3 · El cierre de 2026, paso a paso: siempre la misma foto ─────────────────────────────────────────────────────────────────
create temp table _c (vuelta int, r uuid, c uuid, o uuid);
create function pg_temp.proponer(v int) returns void language plpgsql as $$
declare r uuid; c uuid; o uuid;
begin
  r := case when v = 1 then pg_temp.asi('c1', '2026-12-31', 'closing', 'propuesto', '70000001:300:0 60000001:0:99.95 12900000:0:200.05', 'Regularización de 2026') else (select x.r from _c x where vuelta = 1) end;
  c := pg_temp.asi('c1', '2026-12-31', 'closing', 'propuesto', '10000000:1000:0 12900000:200.05:0 40000001:99.95:0 43000001:0:100 57200001:0:1200', 'Cierre de 2026');
  o := pg_temp.asi('c1', '2027-01-01', 'opening', 'propuesto', '10000000:0:1000 12900000:0:200.05 40000001:0:99.95 43000001:100:0 57200001:1200:0', 'Apertura de 2027');
  insert into _c values (v, r, c, o);
  insert into public.fiscal_year_closing (fiscal_year_id, account_id, company_id, status, regularization_entry_id, closing_entry_id, opening_entry_id)
  select f.id, f.account_id, f.company_id, 'preparado', r, c, o from public.fiscal_year f where f.company_id = pg_temp.i('c1') and f.code = '2026'
  on conflict (fiscal_year_id) do update set regularization_entry_id = excluded.regularization_entry_id, closing_entry_id = excluded.closing_entry_id, opening_entry_id = excluded.opening_entry_id;
end $$;
do $$
declare f jsonb := (select _foto.f from _foto); g jsonb := f - 'dic26';   -- diciembre sí cambia al regularizar: los gastos e ingresos pasan a la 129
  cc _c;
begin
  perform pg_temp.proponer(1); select * into cc from _c where vuelta = 1;
  perform pg_temp.igual('3a propuesto', pg_temp.foto(), f);
  perform pg_temp.validar(cc.r); perform pg_temp.igual('3b regularizado', pg_temp.foto(), g);
  perform pg_temp.validar(cc.c); perform pg_temp.igual('3c cerrado, con la apertura sin validar', pg_temp.foto(), g);
  perform pg_temp.validar(cc.o); perform pg_temp.igual('3d cerrado y abierto', pg_temp.foto(), g);
  if exists (select 1 from public.conta_saldos_que_vienen(pg_temp.i('c1'), '2027-01-31')) then raise exception 'PRUEBA SAL3 3: con la apertura validada sigue trayendo saldos.'; end if;
  if public._conta_arranque(pg_temp.i('c1'), '2028-03-01') <> '2027-01-01' then raise exception 'PRUEBA SAL3 3: 2028 no arranca en 2027.'; end if;
  -- Reabierto el 15 de marzo: se anulan la apertura (su contraasiento, ese día) y el cierre, y se sueltan.
  perform pg_temp.anular(cc.o, '2027-03-15'); perform pg_temp.igual('3e la apertura, anulada', pg_temp.foto(), g);
  perform pg_temp.anular(cc.c);
  update public.fiscal_year_closing set closing_entry_id = null, opening_entry_id = null where company_id = pg_temp.i('c1');
  perform pg_temp.igual('3f reabierto', pg_temp.foto(), g);
  -- Y vuelto a cerrar.
  perform pg_temp.proponer(2); select * into cc from _c where vuelta = 2;
  perform pg_temp.igual('3g otra vez propuesto', pg_temp.foto(), g);
  perform pg_temp.validar(cc.c); perform pg_temp.validar(cc.o); perform pg_temp.igual('3h otra vez cerrado', pg_temp.foto(), g);
  raise notice 'PRUEBA SAL3 · 3: la misma foto en los ocho pasos del cierre';
end $$;

-- 4 · Oeste: el cierre y la apertura llegan de Cegid ───────────────────────────────────────────────────────────────────────
select pg_temp.asi('c3', '2026-01-01', 'migrated', 'validado', '57200001:500:0 10000000:0:500', 'Apertura del ejercicio');
select pg_temp.asi('c3', '2026-03-01', 'migrated', 'validado', '43000001:80:0 70000001:0:80', 'Factura');
select pg_temp.asi('c3', '2026-12-31', 'migrated', 'validado', '57200001:5:0 43000001:0:5', 'CIERRE EJERCICIO 2026');   -- un ajuste: no es el cierre
do $$
declare e text := '10000000:-500.00 12900000:-80.00 43000001:75.00 57200001:505.00'; b uuid := pg_temp.i('c3');
begin
  if pg_temp.sal('c3', '2027-01-31') is distinct from e then raise exception 'PRUEBA SAL3 4a: %', pg_temp.sal('c3', '2027-01-31'); end if;
  perform pg_temp.asi('c3', '2026-12-31', 'migrated', 'validado', '70000001:80:0 12900000:0:80', 'Pérdidas y Ganancias');
  perform pg_temp.asi('c3', '2026-12-31', 'migrated', 'validado', '10000000:500:0 12900000:80:0 43000001:0:75 57200001:0:505', 'Cierre del ejercicio');
  if pg_temp.sal('c3', '2027-01-31') is distinct from e or public.bank_saldo_diario(b, '2027-01-31', '57200001') <> 505 then raise exception 'PRUEBA SAL3 4b: %', pg_temp.sal('c3', '2027-01-31'); end if;
  perform pg_temp.asi('c3', '2027-01-01', 'migrated', 'validado', '10000000:0:500 12900000:0:80 43000001:75:0 57200001:505:0', 'Apertura del ejercicio');
  if pg_temp.sal('c3', '2027-01-31') is distinct from e or public.bank_saldo_diario(b, '2027-01-31', '57200001') <> 505 then raise exception 'PRUEBA SAL3 4c: %', pg_temp.sal('c3', '2027-01-31'); end if;
  raise notice 'PRUEBA SAL3 · 4: con el cierre y la apertura de Cegid, las mismas cifras';
end $$;

-- Con otro nombre también es la apertura; un apunte del día 1 que solo habla de una apertura, no.
do $$ declare v uuid; begin
  update public.journal_entry set concept = 'Apertura contable' where company_id = pg_temp.i('c3') and entry_date = '2027-01-01';
  if public._conta_arranque(pg_temp.i('c3'), '2027-02-01') <> '2027-01-01' then raise exception 'PRUEBA SAL3 4d: no reconoce la apertura con otro nombre.'; end if;
  v := pg_temp.asi('c2', '2027-01-01', 'manual', 'validado', '57200001:1:0 40000001:0:1', 'Apertura de la cuenta del banco');
  if public._conta_arranque(pg_temp.i('c2'), '2027-02-01') <> '2025-01-01' then raise exception 'PRUEBA SAL3 4d: toma por apertura lo que no lo es.'; end if;
  delete from public.journal_line where entry_id = v; delete from public.journal_entry where id = v;
end $$;

-- 5 · Este: 2025 con saldos, 2026 sin su apertura y 2027 también abierto ─────────────────────────────────────────────────────
select pg_temp.asi('c4', '2025-02-01', 'manual', 'validado', '57200001:70:0 10000000:0:70');
select pg_temp.asi('c4', '2025-03-01', 'manual', 'validado', '57200001:7:0 70000001:0:7');
select pg_temp.asi('c4', '2026-02-01', 'manual', 'validado', '60000001:2:0 57200001:0:2');
select pg_temp.asi('c4', '2027-02-01', 'manual', 'validado', '57200001:1:0 70000001:0:1');
do $$ begin
  if pg_temp.sal('c4', '2026-12-31') is distinct from '57200001:-2.00 60000001:2.00' then raise exception 'PRUEBA SAL3 5: 2026 ha cambiado: %', pg_temp.sal('c4', '2026-12-31'); end if;
  if pg_temp.sal('c4', '2027-02-28') is distinct from '10000000:-70.00 12900000:-5.00 57200001:76.00 70000001:-1.00' then raise exception 'PRUEBA SAL3 5: 2027: %', pg_temp.sal('c4', '2027-02-28'); end if;
  if pg_temp.sal('c4', '2028-01-31') is distinct from '10000000:-70.00 12900000:-6.00 57200001:76.00' then raise exception 'PRUEBA SAL3 5: 2028: %', pg_temp.sal('c4', '2028-01-31'); end if;
  if public.bank_saldo_diario(pg_temp.i('c4'), '2026-12-31', '57200001') <> 75 or public.bank_saldo_diario(pg_temp.i('c4'), '2027-02-28', '57200001') <> 76 then raise exception 'PRUEBA SAL3 5: el banco de Este.'; end if;
  if pg_temp.sal('c2', '2027-01-31') is not null then raise exception 'PRUEBA SAL3 5: Sur, sin apuntes, enseña algo.'; end if;
  raise notice 'PRUEBA SAL3 · 5: dos años abiertos y 2026 sin su apertura';
end $$;
-- La migración otra vez, ahora con datos: su propia comparación tiene que salir igual.
\i supabase/migrations/20270102T0730_5ifkx2_sal3_saldos_que_vienen.sql

-- 6 · Por local, y una sola cuenta ─────────────────────────────────────────────────────────────────────────────────────────
update public.journal_line set location_id = pg_temp.i('71') where company_id = pg_temp.i('c4') and debit = 70;
do $$ begin
  if (select string_agg(coalesce(left(location_id::text, 2), '-') || ':' || apertura_debe, ' ' order by location_id) from public.conta_saldos_cuentas(pg_temp.i('c4'), '2027-01-01', '2027-01-31', true) where code = '57200001') is distinct from '9a:70.00 -:5.00' then
    raise exception 'PRUEBA SAL3 6: por local no reparte.'; end if;
  if (select string_agg(code || ':' || debe - haber, ' ' order by code) from public.conta_saldos_que_vienen(pg_temp.i('c4'), '2027-01-31', false, '129')) is distinct from '12900000:-5.00'
     or (select string_agg(code || ':' || debe - haber, ' ' order by code) from public.conta_saldos_que_vienen(pg_temp.i('c4'), '2027-01-31', false, '57200001')) is distinct from '57200001:75.00' then
    raise exception 'PRUEBA SAL3 6: el saldo de una cuenta sola.'; end if;
  if has_function_privilege('anon', 'public.conta_saldos_que_vienen(uuid,date,boolean,text)', 'execute') or not has_function_privilege('authenticated', 'public.conta_saldos_que_vienen(uuid,date,boolean,text)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_grupo_entre(uuid,uuid,date,date)', 'execute') then raise exception 'PRUEBA SAL3 6: los permisos.'; end if;
  if exists (select 1 from pg_proc where proname in ('conta_saldos_cuentas', 'conta_saldos_que_vienen', '_conta_arranque', '_conta_asientos_de_cierre', '_conta_que_se_suma') and prosecdef) then raise exception 'PRUEBA SAL3 6: leen con permisos de más.'; end if;
end $$;
set local session_replication_role = origin;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '9a030000-0000-4000-8000-0000000000e1')::text, true);
set local role authenticated;
do $$ declare v text; begin
  if (select apertura_debe from public.conta_saldos_cuentas('9a030000-0000-4000-8000-0000000000c4', '2027-01-01', '2027-01-31') where code = '57200001') is distinct from 75.00 then raise exception 'PRUEBA SAL3 6: la jefa no ve lo que viene.'; end if;
  -- 2027 no se cierra antes que 2026; y 2026, que no trae nada sumado, no se frena por esto.
  begin
    perform public.conta_cierre_enlazar((select id from public.fiscal_year where company_id = '9a030000-0000-4000-8000-0000000000c4' and code = '2027'), null, null, null);
    raise exception 'PRUEBA SAL3 6: deja preparar el cierre de 2027 con 2026 abierto.';
  exception when check_violation then get stacked diagnostics v = message_text; if v not like 'Antes de cerrar 2027%' then raise; end if; end;
  perform public.conta_cierre_enlazar((select id from public.fiscal_year where company_id = '9a030000-0000-4000-8000-0000000000c4' and code = '2026'), null, null, null);
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', '9a030000-0000-4000-8000-0000000000e3')::text, true);
set local role authenticated;
do $$ begin
  if exists (select 1 from public.conta_saldos_que_vienen('9a030000-0000-4000-8000-0000000000c4', '2027-01-31')) or exists (select 1 from public.conta_saldos_cuentas('9a030000-0000-4000-8000-0000000000c4', '2027-01-01', '2027-01-31')) then
    raise exception 'PRUEBA SAL3 6: una cuenta ajena ve los saldos.'; end if;
end $$;
reset role;

-- 7 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20270102T0730_5ifkx2_sal3_saldos_que_vienen.down.sql
do $$ begin
  if exists (select 1 from _f where antes is distinct from md5(pg_get_functiondef(firma::regprocedure))) then raise exception 'PRUEBA SAL3 7: la vuelta atrás no deja las funciones como estaban.'; end if;
end $$;
do $$ begin raise notice 'PRUEBA SAL3 superada'; end $$;
rollback;
