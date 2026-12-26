-- supabase/staging/sql/20261226_gokp3x_gre1_grupos_de_empresas_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1400 (GRE1 · grupos de empresas y sus informes juntos) y de su vuelta atrás. En una transacción con ROLLBACK. Todo inventado.
--   1 · Crear, cambiar y borrar un grupo, y lo que no deja. 2 · Los saldos son los de conta_saldos_cuentas, fila a fila. 3 · Entre ellas: la factura sí, la comisión del
--   cobro no, lo de fuera no, y el asiento mezclado se dice. 4 · El I.V.A., con la liquidación hecha, y el presentado. 5 · Permisos. 6 · La lista de permisos. 7 · Vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA GRE1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
\i supabase/migrations/20261226T1400_gokp3x_gre1_grupos_de_empresas.sql
\i supabase/migrations/20261226T1400_gokp3x_gre1_grupos_de_empresas.sql
set local session_replication_role = replica;

-- El despacho (a0) con Norte (c1) y Sur (c2); un cliente con su propia cuenta (b0) y su empresa Este (c3), con permiso al despacho; y otra cuenta (d0) sin permiso, Oeste (c4).
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('9a010000-0000-4000-8000-0000000000' || n)::uuid $$;
insert into public.accounts (id, name, slug, tax_advisor_since) values (pg_temp.i('a0'), 'Despacho de Prueba GRE1', 'prueba-gre1', now());
insert into public.accounts (id, name, slug) values (pg_temp.i('b0'), 'Cliente de Prueba GRE1', 'prueba-gre1-b'), (pg_temp.i('d0'), 'Ajena de Prueba GRE1', 'prueba-gre1-d');
insert into auth.users (id, email) values (pg_temp.i('e1'), 'jefa@prueba-gre1.example'), (pg_temp.i('e2'), 'limitada@prueba-gre1.example'), (pg_temp.i('e3'), 'fuera@prueba-gre1.example'), (pg_temp.i('e4'), 'empleada@prueba-gre1.example');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Jefa'), (pg_temp.i('e2'), pg_temp.i('a0'), 'manager', true, 'Limitada'),
  (pg_temp.i('e3'), pg_temp.i('d0'), 'admin', true, 'De fuera'), (pg_temp.i('e4'), pg_temp.i('a0'), 'worker', true, 'Empleada');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas)
values (pg_temp.i('a0'), pg_temp.i('e2'), 'personalizado', '{"contabilidad": 2, "impuestos": 1}', false, array[pg_temp.i('c1')]);
insert into public.company (id, account_id, legal_name, tax_id) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Norte Inventada, S.L.', 'B00000011'), (pg_temp.i('c2'), pg_temp.i('a0'), 'Sur Inventada, S.L.', 'B00000022'),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Este Inventada, S.L.', 'B00000033'), (pg_temp.i('c4'), pg_temp.i('d0'), 'Oeste Inventada, S.L.', 'B00000044');
insert into public.conta_despacho_empresa (account_id, codigo, company_id) values (pg_temp.i('a0'), '903', pg_temp.i('c3')), (pg_temp.i('a0'), '904', pg_temp.i('c4'));
insert into public.company_tax_presenter (account_id, company_id, mode, advisor_account_id, advisor_basis, consented_at, consented_by) values (pg_temp.i('b0'), pg_temp.i('c3'), 'advisor', pg_temp.i('a0'), 'power_of_attorney', now(), pg_temp.i('e1'));
insert into public.fiscal_year (account_id, company_id, code, starts_on, ends_on)
select c.account_id, c.id, '2026', '2026-01-01', '2026-12-31' from public.company c where c.id in (pg_temp.i('c1'), pg_temp.i('c2'), pg_temp.i('c3'), pg_temp.i('c4'));

create function pg_temp.cta(e text, cod text, nombre text, nif text default null, que text default null) returns void language plpgsql as $$
declare k uuid := gen_random_uuid(); t uuid := gen_random_uuid(); c public.company;
begin
  select * into c from public.company where id = pg_temp.i(e);
  insert into public.company_account (id, account_id, company_id, plan, code, template_code, name, kind, source) values (k, c.account_id, c.id, 'general', cod, left(cod, 3), nombre, 'own', 'manual');
  if que = 'customer' then
    select id into t from public.party where account_id = c.account_id and tax_id = nif;
    if t is null then t := gen_random_uuid(); insert into public.party (id, account_id, name, tax_id) values (t, c.account_id, nombre, nif); end if;
  elsif que = 'supplier' then insert into public.supplier (id, account_id, name, tax_id) values (t, c.account_id, nombre, nif); end if;
  if que is not null then insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source) values (c.account_id, c.id, k, que, t::text, 'principal', 'manual'); end if;
end $$;
create temp sequence _n;
-- Un asiento: 'cuenta:debe:haber …'.
create function pg_temp.asi(e text, dia date, de text, lineas text, asi uuid default gen_random_uuid()) returns uuid language plpgsql as $$
declare c public.company; x text; p int := 0; n int := nextval('_n');
begin
  select * into c from public.company where id = pg_temp.i(e);
  insert into public.journal_entry (id, account_id, company_id, fiscal_year_id, series, number, entry_date, concept, source_type, status, validated_at, chain_seq, hash)
  select asi, c.account_id, c.id, f.id, 1, n, dia, 'Prueba GRE1', de, 'validado', now(), n, n::text from public.fiscal_year f where f.company_id = c.id;
  foreach x in array string_to_array(lineas, ' ') loop
    p := p + 1;
    insert into public.journal_line (account_id, company_id, entry_id, position, company_account_id, debit, credit)
    select c.account_id, c.id, asi, p, a.id, split_part(x, ':', 2)::numeric, split_part(x, ':', 3)::numeric from public.company_account a where a.company_id = c.id and a.code = split_part(x, ':', 1);
    if not found then raise exception 'PRUEBA GRE1: falta la cuenta %', x; end if;
  end loop;
  return asi;
end $$;
select pg_temp.cta('c1', '43000001', 'Sur, cliente', 'B00000022', 'customer'), pg_temp.cta('c1', '43000002', 'Cliente de fuera', 'B00000099', 'customer'), pg_temp.cta('c1', '43000000', 'Clientes varios'),
       pg_temp.cta('c1', '70000000', 'Ventas'), pg_temp.cta('c1', '47700021', 'IVA repercutido'), pg_temp.cta('c1', '47500000', 'Hacienda'), pg_temp.cta('c1', '57200001', 'Banco'),
       pg_temp.cta('c1', '62600000', 'Comisiones'), pg_temp.cta('c1', '10000000', 'Capital');
select pg_temp.cta('c2', '41000001', 'Norte, acreedor', 'B00000011', 'supplier'), pg_temp.cta('c2', '62900000', 'Otros servicios'), pg_temp.cta('c2', '47200021', 'IVA soportado'), pg_temp.cta('c2', '57200001', 'Banco');
select pg_temp.cta('c3', '40000001', 'Norte, proveedor', 'B00000011', 'supplier'), pg_temp.cta('c3', '60000000', 'Compras');

-- Norte: el capital; una factura a Sur que Sur tiene; una que Sur no tiene; una a uno de fuera; el cobro de media, con su comisión; un resumen con Sur y otro de fuera; y la liquidación del I.V.A.
select pg_temp.asi('c1', '2026-01-02', 'opening', '57200001:3000:0 10000000:0:3000');
select pg_temp.asi('c1', '2026-01-10', 'manual', '43000001:1210:0 70000000:0:1000 47700021:0:210', pg_temp.i('f1'));
select pg_temp.asi('c1', '2026-02-10', 'manual', '43000001:121:0 70000000:0:100 47700021:0:21');
select pg_temp.asi('c1', '2026-02-11', 'manual', '43000002:605:0 70000000:0:500 47700021:0:105');
select pg_temp.asi('c1', '2026-03-01', 'bank', '57200001:600:0 62600000:5:0 43000001:0:605');
select pg_temp.asi('c1', '2026-03-05', 'manual', '43000001:121:0 43000002:121:0 70000000:0:200 47700021:0:42');
select pg_temp.asi('c1', '2026-03-31', 'vat_settlement', '47700021:378:0 47500000:0:378');
-- Clientes varios, con el tercero en la línea: también es Sur.
select pg_temp.asi('c1', '2026-03-20', 'manual', '43000000:12.1:0 70000000:0:10 47700021:0:2.1', pg_temp.i('f2'));
update public.journal_line set party_id = (select id from public.party where account_id = pg_temp.i('a0') and tax_id = 'B00000022') where entry_id = pg_temp.i('f2') and position = 1;
select pg_temp.asi('c2', '2026-01-10', 'manual', '62900000:1000:0 47200021:210:0 41000001:0:1210');
select pg_temp.asi('c2', '2026-03-01', 'bank', '41000001:605:0 57200001:0:605');
select pg_temp.asi('c3', '2026-02-20', 'manual', '60000000:50:0 40000001:0:50');
insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, issue_date, qualification, tax_base, tax_rate, tax_amount, source_type)
values (pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('f1'), 'issued', 'F1', '2026-01-10', 'S1', 1000, 21, 210, 'manual'),
       (pg_temp.i('a0'), pg_temp.i('c1'), pg_temp.i('f1'), 'issued', 'F1', '2026-02-11', 'S1', 800, 21, 168, 'manual');
insert into public.vat_book_entry (account_id, company_id, entry_id, book, invoice_type, issue_date, tax_base, tax_rate, tax_amount, deductible_amount, source_type)
values (pg_temp.i('a0'), pg_temp.i('c2'), pg_temp.i('f1'), 'received', 'F1', '2026-01-10', 1000, 21, 210, 210, 'manual');
set local session_replication_role = origin;

create function pg_temp.soy(p uuid) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', p::text, true), set_config('folvy.cuenta_activa', '', true);
end $$;
create temp table _g (k text primary key, id uuid);
grant select, insert, update on _g to authenticated;

-- 1 · El grupo, con el papel de usuario ────────────────────────────────────────────────────────────────────────────────────
select pg_temp.soy(pg_temp.i('e1'));
set local role authenticated;
do $$
declare r jsonb; g uuid;
begin
  r := public.conta_grupos();
  if not (r ->> 'puede')::boolean or jsonb_array_length(r -> 'grupos') <> 0 or jsonb_array_length(r -> 'empresas') <> 3 then raise exception 'PRUEBA GRE1 · 1: la lista de salida: %', r; end if;
  begin perform public.conta_grupo_guardar(null, '  ', '{}'); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Ponle un nombre%' then raise; end if; end;
  begin perform public.conta_grupo_guardar(null, 'Con ajena', array[pg_temp.i('c4')]); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Alguna de esas empresas%' then raise; end if; end;
  r := public.conta_grupo_guardar(null, ' Grupo Inventado ', array[pg_temp.i('c1')]);
  g := (r ->> 'id')::uuid; insert into _g values ('g', g);
  if r ->> 'texto' <> 'Grupo creado: Grupo Inventado, con 1 empresa.' then raise exception 'PRUEBA GRE1 · 1: dice: %', r; end if;
  begin perform public.conta_grupo_guardar(null, 'grupo inventado', '{}'); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Ya hay un grupo%' then raise; end if; end;
  r := public.conta_grupo_guardar(g, 'Grupo Inventado', array[pg_temp.i('c1'), pg_temp.i('c2'), pg_temp.i('c3'), pg_temp.i('c3')]);
  if r ->> 'texto' <> 'Guardado: Grupo Inventado, con 3 empresas.' then raise exception 'PRUEBA GRE1 · 1: dice: %', r; end if;
  r := public.conta_grupo_guardar(null, 'De paso', '{}');
  r := public.conta_grupo_borrar((r ->> 'id')::uuid);
  if r ->> 'texto' not like 'Grupo borrado: De paso%' or jsonb_array_length(public.conta_grupos() -> 'grupos') <> 1 then raise exception 'PRUEBA GRE1 · 1: no borra.'; end if;
  raise notice 'PRUEBA GRE1 · 1: se crea, se cambia y se borra; ni sin nombre, ni repetido, ni con una empresa ajena.';
end $$;
reset role;

-- 2 · La misma vara ────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare g uuid := (select id from _g where k = 'g'); e uuid; n int; r jsonb;
begin
  foreach e in array array[pg_temp.i('c1'), pg_temp.i('c2'), pg_temp.i('c3')] loop
    r := public.conta_grupo_saldos(g, e, '2026-01-01', '2026-03-31');
    select count(*) into n from (
      (select to_jsonb(s) - 'location_id' - 'brand_id' from public.conta_saldos_cuentas(e, '2026-01-01', '2026-03-31') s except all select x from jsonb_array_elements(r -> 'saldos') x)
      union all (select x from jsonb_array_elements(r -> 'saldos') x except all select to_jsonb(s) - 'location_id' - 'brand_id' from public.conta_saldos_cuentas(e, '2026-01-01', '2026-03-31') s)) d;
    if n <> 0 or jsonb_array_length(r -> 'saldos') = 0 then raise exception 'PRUEBA GRE1 · 2: % no da lo mismo que conta_saldos_cuentas (% filas de diferencia).', e, n; end if;
    if r ->> 'modelo' <> 'abreviado' or r -> 'ejercicio' ->> 'inicio' <> '2026-01-01' then raise exception 'PRUEBA GRE1 · 2: el modelo o el ejercicio: %', r - 'saldos'; end if;
  end loop;
  raise notice 'PRUEBA GRE1 · 2: las tres columnas, fila a fila, los saldos de su balance.';
end $$;

-- 3 · Entre ellas ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create function pg_temp.entre(e text, desde date default '2026-01-01') returns text language sql as $$
  select string_agg((x ->> 'code') || '=' || ((x ->> 'inicial_debe')::numeric + (x ->> 'periodo_debe')::numeric - (x ->> 'inicial_haber')::numeric - (x ->> 'periodo_haber')::numeric)::float8, ' ' order by x ->> 'code')
    from jsonb_array_elements(public.conta_grupo_saldos((select id from _g where k = 'g'), pg_temp.i(e), desde, '2026-03-31') -> 'entre') x $$;
do $$
declare r jsonb;
begin
  -- 1210 + 121 + 121 - 605 = 847 en su subcuenta y 12,10 en clientes varios; de ventas, las de las tres facturas limpias; la comisión y el resumen mezclado, no.
  if pg_temp.entre('c1') is distinct from '43000000=12.1 43000001=847 70000000=-1110' then raise exception 'PRUEBA GRE1 · 3: Norte: %', pg_temp.entre('c1'); end if;
  if pg_temp.entre('c1', '2026-03-01') is distinct from pg_temp.entre('c1') then raise exception 'PRUEBA GRE1 · 3: cambia con el día desde el que se mira.'; end if;
  if pg_temp.entre('c2') is distinct from '41000001=-605 62900000=1000' then raise exception 'PRUEBA GRE1 · 3: Sur: %', pg_temp.entre('c2'); end if;
  if pg_temp.entre('c3') is distinct from '40000001=-50 60000000=50' then raise exception 'PRUEBA GRE1 · 3: Este: %', pg_temp.entre('c3'); end if;
  r := public.conta_grupo_saldos((select id from _g where k = 'g'), pg_temp.i('c1'), '2026-01-01', '2026-03-31');
  if (r ->> 'mezclados')::int <> 1 or exists (select 1 from jsonb_array_elements(r -> 'entre') x where x ->> 'con' <> pg_temp.i('c2')::text) then raise exception 'PRUEBA GRE1 · 3: los mezclados o con quién: %', r - 'saldos'; end if;
  raise notice 'PRUEBA GRE1 · 3: entre ellas, sus facturas; ni la comisión, ni lo de fuera, ni el asiento mezclado, que se dice.';
end $$;

-- 4 · El I.V.A. ────────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare g uuid := (select id from _g where k = 'g'); r jsonb; t uuid := gen_random_uuid();
begin
  r := public.conta_grupo_iva(g, pg_temp.i('c1'), 2026, 1);
  if r <> '{"estado": "libros", "repercutido": 378, "soportado": 0}' then raise exception 'PRUEBA GRE1 · 4: con la 477 liquidada, Norte: %', r; end if;
  if public.conta_grupo_iva(g, pg_temp.i('c2'), 2026, 1) <> '{"estado": "libros", "repercutido": 0, "soportado": 210}' then raise exception 'PRUEBA GRE1 · 4: Sur: %', public.conta_grupo_iva(g, pg_temp.i('c2'), 2026, 1); end if;
  set local session_replication_role = replica;
  insert into public.tax_return (id, account_id, company_id, form_code, fiscal_year, cadence, period, due_date, status, result_kind, amount, filed_at, filed_via, aeat_csv)
  values (t, pg_temp.i('a0'), pg_temp.i('c1'), '303', 2026, 'quarterly', '1T', '2026-04-20', 'filed', 'to_pay', 350, now(), 'outside', 'PRUEBA');
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value) values (t, pg_temp.i('a0'), pg_temp.i('c1'), '27', 380), (t, pg_temp.i('a0'), pg_temp.i('c1'), '45', 30);
  set local session_replication_role = origin;
  if public.conta_grupo_iva(g, pg_temp.i('c1'), 2026, 1) <> '{"estado": "presentado", "repercutido": 380, "soportado": 30}' then raise exception 'PRUEBA GRE1 · 4: presentado: %', public.conta_grupo_iva(g, pg_temp.i('c1'), 2026, 1); end if;
  raise notice 'PRUEBA GRE1 · 4: el I.V.A. sale de los libros aunque la 477 esté a cero, y del 303 si está presentado.';
end $$;

-- 5 · Permisos ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare g uuid := (select id from _g where k = 'g'); r jsonb;
begin
  -- Quien solo ve Norte: ve el grupo, no las cifras de Sur, y al guardar no la saca.
  perform pg_temp.soy(pg_temp.i('e2'));
  r := public.conta_grupos();
  if jsonb_array_length(r -> 'empresas') <> 1 or (select count(*) from jsonb_array_elements(r -> 'grupos' -> 0 -> 'empresas') x where (x ->> 've')::boolean) <> 1 then raise exception 'PRUEBA GRE1 · 5: la limitada ve: %', r; end if;
  perform public.conta_grupo_saldos(g, pg_temp.i('c1'), '2026-01-01', '2026-03-31');
  begin perform public.conta_grupo_saldos(g, pg_temp.i('c2'), '2026-01-01', '2026-03-31'); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'No tienes permiso%' then raise; end if; end;
  begin perform public.conta_grupo_iva(g, pg_temp.i('c2'), 2026, 1); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'No tienes permiso%' then raise; end if; end;
  if public.conta_grupo_guardar(g, 'Grupo Inventado', array[pg_temp.i('c1')]) ->> 'texto' not like '%3 empresas.' then raise exception 'PRUEBA GRE1 · 5: la limitada saca lo que no ve.'; end if;
  -- Una empleada: ve, no cambia.
  perform pg_temp.soy(pg_temp.i('e4'));
  if (public.conta_grupos() ->> 'puede')::boolean then raise exception 'PRUEBA GRE1 · 5: una empleada puede cambiar.'; end if;
  begin perform public.conta_grupo_borrar(g); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Los grupos los cambia%' then raise; end if; end;
  -- De fuera: nada.
  perform pg_temp.soy(pg_temp.i('e3'));
  begin perform public.conta_grupos(); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Los grupos de empresas son de un despacho%' then raise; end if; end;
  begin perform public.conta_grupo_saldos(g, pg_temp.i('c1'), '2026-01-01', '2026-03-31'); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'Esa empresa no está en ese grupo%' then raise; end if; end;
  -- El cliente retira el permiso: su columna se cierra.
  update public.company_tax_presenter set revoked_at = now() where company_id = pg_temp.i('c3');
  perform pg_temp.soy(pg_temp.i('e1'));
  begin perform public.conta_grupo_saldos(g, pg_temp.i('c3'), '2026-01-01', '2026-03-31'); raise exception 'SIN FRENO'; exception when others then if sqlerrm not like 'No tienes permiso%' then raise; end if; end;
  if has_function_privilege('anon', 'public.conta_grupos()', 'execute') or has_function_privilege('anon', 'public.conta_grupo_saldos(uuid,uuid,date,date)', 'execute')
     or has_function_privilege('authenticated', 'public._conta_grupo_entre(uuid,uuid,date,date)', 'execute') or has_table_privilege('authenticated', 'public.conta_grupo_empresas', 'select')
     or has_table_privilege('authenticated', 'public.conta_grupo_empresas_miembro', 'select') then raise exception 'PRUEBA GRE1 · 5: permisos de más.'; end if;
  raise notice 'PRUEBA GRE1 · 5: cada persona, solo las empresas que puede ver; de fuera, nada.';
end $$;

-- 6 · En su módulo: quien no tiene Contabilidad no llega a estas funciones. En la base local, que nace sin reglas, se pone la de contabilidad.
insert into public.conta_acceso_regla (orden, tipo, patron, modulo, por_que)
select 1, 'ambos', '^conta_', 'contabilidad', 'PRUEBA GRE1' where not exists (select 1 from public.conta_acceso_regla);
\i supabase/migrations/20261226T1405_gokp3x_gre1_en_su_modulo.sql
do $$ declare v text; begin
  select string_agg(recurso || ' ' || modulo || ' ' || nivel, ', ' order by recurso) into v from public.conta_acceso_recurso where tipo = 'rpc' and recurso ~ '^conta_grupo(s$|_(guardar|borrar|saldos|iva)$)';
  if v is distinct from 'conta_grupo_borrar contabilidad 3, conta_grupo_guardar contabilidad 2, conta_grupo_iva contabilidad 1, conta_grupo_saldos contabilidad 1, conta_grupos contabilidad 1' then
    raise exception 'PRUEBA GRE1 · 6: en la lista de permisos sale «%».', v; end if;
  raise notice 'PRUEBA GRE1 · 6: ver, cambiar y borrar piden cada uno su permiso de Contabilidad.';
end $$;

\i supabase/vuelta-atras/20261226T1405_gokp3x_gre1_en_su_modulo.down.sql
\i supabase/vuelta-atras/20261226T1400_gokp3x_gre1_grupos_de_empresas.down.sql
do $$ begin
  if exists (select 1 from public.conta_acceso_recurso where recurso = 'conta_grupos') or to_regclass('public.conta_grupo_empresas') is not null or to_regprocedure('public.conta_grupos()') is not null
     or to_regprocedure('public.conta_grupo_guardar(uuid,text,uuid[])') is not null or to_regprocedure('public.conta_grupo_borrar(uuid)') is not null or to_regprocedure('public.conta_grupo_saldos(uuid,uuid,date,date)') is not null
     or to_regprocedure('public.conta_grupo_iva(uuid,uuid,integer,integer)') is not null or to_regprocedure('public._conta_grupo_entre(uuid,uuid,date,date)') is not null or to_regprocedure('public._conta_grupo_ve(uuid,uuid,text)') is not null then
    raise exception 'PRUEBA GRE1 · 7: queda algo.'; end if;
  raise notice 'PRUEBA GRE1 · 7: vuelta atrás, como estaba.';
end $$;
rollback;
