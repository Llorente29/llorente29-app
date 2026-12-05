-- supabase/staging/sql/20261211_a_permisos_prueba.sql
--
-- SOLO STAGING. Prueba de la 0200, la 0210 y la 0220 (permisos como en ERP10), con \i dentro de la transacción y
-- ROLLBACK: staging no cambia. Con la cuenta D de las semillas (la Asesoría de Prueba Oeste), su administradora (…d1) y
-- una persona nueva de prueba (…e1), que solo existe dentro de esta transacción:
--   0. Antes: lo que ve la administradora (asientos, empresas, personas) y si cada función de empresa le dice que sí.
--   1. Clasificación: lo común y lo de cada módulo, y cuántas funciones quedan sin clasificar (aviso).
--   2. Sin fila, nada cambia: la persona nueva lee lo mismo que antes y la puerta la deja pasar.
--   3. Perfil Laboral: la administradora se lo pone; su papel pasa a encargado y le da lab_permiso. Lee cero asientos y
--      cero facturas, la puerta le cierra journal_* y la escritura en journal_entry, y le abre lab_*.
--   4. Contable con «solo esta empresa»: ve esa empresa y no las demás; _conta_gestoria_puede y las de impuestos le dicen
--      que no a otra empresa; Solo consulta no puede cambiar (la puerta: una función volatile, no).
--   5. Nadie se cambia su papel ni sus permisos: ni ella (no es administradora) ni la administradora los suyos.
--   6. La administradora, IGUAL antes y después: los mismos números y las mismas respuestas.
--   7. El informe de accesos: los cambios de permisos salen, con quién y a quién.
--   8. La vuelta atrás (0220, 0210 y 0200): sin políticas acc_limite, sin el disparador y las tres funciones con su md5.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PERMISOS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

-- Las huellas de las tres funciones antes de la 0210 (la vuelta atrás tiene que dejarlas igual).
create temp table _p_md5 on commit drop as
  select f, md5(pg_get_functiondef(to_regprocedure(f))) h
    from unnest(array['public._conta_gestoria_puede(uuid)', 'public.conta_impuesto_puede_ver(uuid)', 'public.conta_impuesto_puede_gestionar(uuid)']) f;

-- 0 · Antes: lo que ve la administradora ──────────────────────────────────────────────────────────────────────────────
create temp table _p_antes (clave text primary key, valor text) on commit drop;
grant all on _p_antes, _p_md5 to authenticated;
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);
set local role authenticated;
insert into _p_antes values
  ('asientos', (select count(*)::text from public.journal_entry)),
  ('empresas', (select count(*)::text from public.company)),
  ('personas', (select count(*)::text from public.user_profiles)),
  ('facturas', (select count(*)::text from public.customer_invoice)),
  ('impuesto_ver', (select string_agg(public.conta_impuesto_puede_ver(id)::text, ',' order by id) from public.company)),
  ('impuesto_gestionar', (select string_agg(public.conta_impuesto_puede_gestionar(id)::text, ',' order by id) from public.company));
reset role;

\i supabase/migrations/20261211T0200_a_permisos_anade.sql
-- Un respaldo de esta migración que quedara de un ensayo anterior en staging (se queda el primero) no vale para esta prueba.
delete from public.funcion_respaldo where migracion = '20261211T0210_a_permisos_cierra';
\i supabase/migrations/20261211T0210_a_permisos_cierra.sql
\i supabase/migrations/20261211T0220_a_permisos_puerta.sql

-- Una función de contabilidad que cambia algo (para «Solo consulta», 4h); la tabla no se lee con sesión.
create temp table _p_escribe on commit drop as
  select recurso from public.conta_acceso_recurso where tipo = 'rpc' and modulo = 'contabilidad' and nivel = 2 order by recurso limit 1;
grant select on _p_escribe to authenticated;

-- La persona de prueba (solo en esta transacción), encargada en la cuenta D.
insert into auth.users (instance_id, id, aud, role, email)
values ('00000000-0000-0000-0000-000000000000', 'c01d0000-0000-4000-8000-0000000000e1', 'authenticated', 'authenticated', 'permisos.prueba@prueba.sumied.test');
insert into public.user_profiles (user_id, account_id, role, active, display_name)
values ('c01d0000-0000-4000-8000-0000000000e1', 'c01d0000-0000-4000-8000-00000000000d', 'worker', true, 'Prueba Permisos');

-- Un ayudante: la puerta como la llama la API (ruta y método), como ella.
create or replace function pg_temp.puerta(p_ruta text, p_metodo text) returns text language plpgsql as $$
begin
  perform set_config('request.path', p_ruta, true);
  perform set_config('request.method', p_metodo, true);
  perform public.conta_antes_de_cada_peticion();
  return 'pasa';
exception when sqlstate '42501' then return 'no';
end $$;
create or replace function pg_temp.olvidar() returns void language sql as $$
  select set_config('sumied.acceso', '', true), set_config('folvy.cuenta_activa', '', true)
$$;

-- 1 · Clasificación ────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare v record; n_fuera int;
begin
  for v in select * from (values
      ('rpc', 'mis_empresas', 'comun'), ('rpc', 'conta_acceso_mio', 'comun'), ('tabla', 'accounts', 'comun'),
      ('tabla', 'company', 'comun'), ('tabla', 'journal_entry', 'contabilidad'), ('tabla', 'customer_invoice', 'facturacion'),
      ('tabla', 'lab_permiso', 'personal'), ('tabla', 'tax_return', 'impuestos'), ('rpc', 'conta_impuesto_303_calcular', 'impuestos'),
      ('rpc', 'conta_qbo_emision_pedir', 'facturacion'), ('rpc', 'conta_acceso_guardar', 'administracion')) x(tipo, recurso, modulo) loop
    if not exists (select 1 from public.conta_acceso_recurso r where r.tipo = v.tipo and r.recurso = v.recurso and r.modulo = v.modulo)
       and (v.tipo = 'tabla' and to_regclass('public.' || v.recurso) is not null
            or v.tipo = 'rpc' and exists (select 1 from pg_proc where proname = v.recurso)) then
      raise exception 'PRUEBA PERMISOS 1a: % % no va a %', v.tipo, v.recurso, v.modulo;
    end if;
  end loop;
  select count(*) into n_fuera from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^_' and p.proname ~ '^(conta_|lab_|journal|bank)'
     and has_function_privilege('authenticated', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype
     and not exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'rpc' and r.recurso = p.proname);
  if n_fuera > 0 then
    raise notice 'Sin clasificar: %', (select string_agg(p.proname, ' ') from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^_' and p.proname ~ '^(conta_|lab_|journal|bank)'
        and has_function_privilege('authenticated', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype
        and not exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'rpc' and r.recurso = p.proname));
  end if;
  if n_fuera > 0 then raise exception 'PRUEBA PERMISOS 1b: % funciones de Sumied sin clasificar.', n_fuera; end if;
  raise notice 'PRUEBA PERMISOS 1: clasificadas % funciones y % tablas; sin clasificar (de Folvy, cerradas a quien tiene límites): %',
    (select count(*) from public.conta_acceso_recurso where tipo = 'rpc'), (select count(*) from public.conta_acceso_recurso where tipo = 'tabla'),
    (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname !~ '^_'
       and has_function_privilege('authenticated', p.oid, 'execute') and p.prorettype <> 'trigger'::regtype
       and not exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'rpc' and r.recurso = p.proname));
end $$;

-- 2 · Sin fila, nada cambia ────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000e1", "role": "authenticated"}', true);
select pg_temp.olvidar();
set local role authenticated;
do $$ begin
  if not public._acc_libre() then raise exception 'PRUEBA PERMISOS 2a: sin fila ya tiene límites.'; end if;
  if pg_temp.puerta('/rpc/journal_entry_canonico', 'POST') <> 'pasa' then raise exception 'PRUEBA PERMISOS 2b: la puerta cierra sin fila.'; end if;
  if (public.conta_acceso_mio()->>'libre')::boolean is not true then raise exception 'PRUEBA PERMISOS 2c'; end if;
end $$;
reset role;

-- 3 · Perfil Laboral ───────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);
select pg_temp.olvidar();
do $$
declare v jsonb;
begin
  v := public.conta_acceso_guardar('c01d0000-0000-4000-8000-00000000000d', 'c01d0000-0000-4000-8000-0000000000e1', 'laboral',
         public.conta_acceso_perfil('laboral')->'modulos', '{}'::jsonb, true, '{}');
  if v->>'perfil' <> 'laboral' or v->>'rol' <> 'manager' then raise exception 'PRUEBA PERMISOS 3a: %', v; end if;
  if not exists (select 1 from public.lab_permiso where account_id = 'c01d0000-0000-4000-8000-00000000000d' and user_id = 'c01d0000-0000-4000-8000-0000000000e1') then
    raise exception 'PRUEBA PERMISOS 3b: Laboral sin lab_permiso.';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000e1", "role": "authenticated"}', true);
select pg_temp.olvidar();
set local role authenticated;
do $$
declare n int;
begin
  if public._acc_libre() then raise exception 'PRUEBA PERMISOS 3c: Laboral sin límites.'; end if;
  select count(*) into n from public.journal_entry;
  if n <> 0 then raise exception 'PRUEBA PERMISOS 3d: Laboral lee % asientos.', n; end if;
  select count(*) into n from public.customer_invoice;
  if n <> 0 then raise exception 'PRUEBA PERMISOS 3e: Laboral lee % facturas.', n; end if;
  if pg_temp.puerta('/rpc/journal_entry_canonico', 'POST') <> 'no' then raise exception 'PRUEBA PERMISOS 3f: la puerta abre journal_*.'; end if;
  if pg_temp.puerta('/rpc/conta_impuesto_303_calcular', 'POST') <> 'no' then raise exception 'PRUEBA PERMISOS 3g: abre impuestos.'; end if;
  if pg_temp.puerta('/journal_entry', 'POST') <> 'no' then raise exception 'PRUEBA PERMISOS 3h: deja escribir asientos.'; end if;
  if pg_temp.puerta('/journal_entry', 'GET') <> 'pasa' then raise exception 'PRUEBA PERMISOS 3i: leer una tabla con RLS lo decide la RLS.'; end if;
  if pg_temp.puerta('/rpc/mis_empresas', 'POST') <> 'pasa' then raise exception 'PRUEBA PERMISOS 3j: no arranca.'; end if;
  if exists (select 1 from pg_proc where proname = 'lab_ficha') and pg_temp.puerta('/rpc/lab_ficha', 'POST') <> 'pasa' then
    raise exception 'PRUEBA PERMISOS 3k: Laboral no abre lab_ficha.';
  end if;
  if pg_temp.puerta('/rpc/una_funcion_que_no_existe', 'POST') <> 'no' then raise exception 'PRUEBA PERMISOS 3l: abre lo no clasificado.'; end if;
  if (public.conta_acceso_mio()->>'perfil') <> 'laboral' then raise exception 'PRUEBA PERMISOS 3m'; end if;
end $$;
reset role;

-- 4 · Contable con «solo esta empresa», y Solo consulta ────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);
select pg_temp.olvidar();
select public.conta_acceso_guardar('c01d0000-0000-4000-8000-00000000000d', 'c01d0000-0000-4000-8000-0000000000e1', 'contable',
         public.conta_acceso_perfil('contable')->'modulos', '{}'::jsonb, false, array['c01d0000-0000-4000-8000-0000000000d2'::uuid]);
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000e1", "role": "authenticated"}', true);
select pg_temp.olvidar();
set local role authenticated;
do $$
declare n int;
begin
  select count(*) into n from public.company;
  if n <> 1 or not exists (select 1 from public.company where id = 'c01d0000-0000-4000-8000-0000000000d2') then
    raise exception 'PRUEBA PERMISOS 4a: con solo una empresa ve %.', n;
  end if;
  if pg_temp.puerta('/rpc/journal_entry_canonico', 'POST') <> 'pasa' then raise exception 'PRUEBA PERMISOS 4b: Contable no abre asientos.'; end if;
  if pg_temp.puerta('/rpc/lab_ficha', 'POST') <> 'no' and exists (select 1 from pg_proc where proname = 'lab_ficha') then
    raise exception 'PRUEBA PERMISOS 4c: Contable abre lo laboral.';
  end if;
  if not public.conta_impuesto_puede_ver('c01d0000-0000-4000-8000-0000000000d2') then raise exception 'PRUEBA PERMISOS 4d'; end if;
end $$;
reset role;
-- Otra empresa de la cuenta D (si la semilla no tiene, una de prueba): las tres funciones le dicen que no.
insert into public.company (id, account_id, legal_name, tax_id)
select 'c01d0000-0000-4000-8000-0000000000e2', 'c01d0000-0000-4000-8000-00000000000d', 'Otra de prueba SL', 'B00000000'
 where not exists (select 1 from public.company where account_id = 'c01d0000-0000-4000-8000-00000000000d' and id <> 'c01d0000-0000-4000-8000-0000000000d2');
create temp table _p_otra on commit drop as
  select id from public.company where account_id = 'c01d0000-0000-4000-8000-00000000000d' and id <> 'c01d0000-0000-4000-8000-0000000000d2' limit 1;
grant select on _p_otra to authenticated;
select pg_temp.olvidar();
set local role authenticated;
do $$
declare v_otra uuid := (select id from _p_otra);
begin
  if public.conta_impuesto_puede_ver(v_otra) or public.conta_impuesto_puede_gestionar(v_otra) then
    raise exception 'PRUEBA PERMISOS 4e: impuestos de otra empresa.';
  end if;
  begin
    perform public._conta_gestoria_puede(v_otra);
    raise exception 'PRUEBA PERMISOS 4f: _conta_gestoria_puede deja otra empresa.';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);
select pg_temp.olvidar();
select public.conta_acceso_guardar('c01d0000-0000-4000-8000-00000000000d', 'c01d0000-0000-4000-8000-0000000000e1', 'consulta',
         public.conta_acceso_perfil('consulta')->'modulos', '{}'::jsonb, true, '{}');
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000e1", "role": "authenticated"}', true);
select pg_temp.olvidar();
set local role authenticated;
do $$ begin
  if pg_temp.puerta('/rpc/conta_acceso_mio', 'POST') <> 'pasa' then raise exception 'PRUEBA PERMISOS 4g'; end if;
  if exists (select 1 from _p_escribe) and pg_temp.puerta('/rpc/' || (select recurso from _p_escribe), 'POST') <> 'no' then
    raise exception 'PRUEBA PERMISOS 4h: Solo consulta cambia la contabilidad.';
  end if;
  if pg_temp.puerta('/journal_entry', 'PATCH') <> 'no' or pg_temp.puerta('/journal_entry', 'DELETE') <> 'no' then
    raise exception 'PRUEBA PERMISOS 4i: Solo consulta escribe o borra.';
  end if;
end $$;

-- 5 · Nadie se cambia lo suyo ──────────────────────────────────────────────────────────────────────────────────────────
do $$ begin
  begin
    update public.user_profiles set role = 'admin' where user_id = 'c01d0000-0000-4000-8000-0000000000e1';
    raise exception 'PRUEBA PERMISOS 5a: se puso administradora a sí misma.';
  exception when sqlstate '42501' then null; end;
  begin
    perform public.conta_acceso_guardar('c01d0000-0000-4000-8000-00000000000d', 'c01d0000-0000-4000-8000-0000000000e1', 'administrador',
              '{}'::jsonb, '{}'::jsonb, true, '{}');
    raise exception 'PRUEBA PERMISOS 5b: se cambió sus permisos sin ser administradora.';
  exception when sqlstate '42501' then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);
select pg_temp.olvidar();
do $$ begin
  begin
    perform public.conta_acceso_guardar('c01d0000-0000-4000-8000-00000000000d', 'c01d0000-0000-4000-8000-0000000000d1', 'consulta',
              '{}'::jsonb, '{}'::jsonb, true, '{}');
    raise exception 'PRUEBA PERMISOS 5c: la administradora se cambió los suyos.';
  exception when sqlstate '42501' then null; end;
end $$;

-- 6 · La administradora, igual antes y después ─────────────────────────────────────────────────────────────────────────
set local role authenticated;
do $$
declare v record; v_ahora text;
begin
  if not public._acc_libre() then raise exception 'PRUEBA PERMISOS 6a: la administradora con límites.'; end if;
  for v in select * from _p_antes loop
    v_ahora := case v.clave
      when 'asientos' then (select count(*)::text from public.journal_entry)
      when 'empresas' then (select (count(*) - count(*) filter (where id = 'c01d0000-0000-4000-8000-0000000000e2'))::text from public.company)
      when 'personas' then (select (count(*) - 1)::text from public.user_profiles)
      when 'facturas' then (select count(*)::text from public.customer_invoice)
      when 'impuesto_ver' then (select string_agg(public.conta_impuesto_puede_ver(id)::text, ',' order by id) from public.company where id <> 'c01d0000-0000-4000-8000-0000000000e2')
      when 'impuesto_gestionar' then (select string_agg(public.conta_impuesto_puede_gestionar(id)::text, ',' order by id) from public.company where id <> 'c01d0000-0000-4000-8000-0000000000e2')
    end;
    if v_ahora is distinct from v.valor then raise exception 'PRUEBA PERMISOS 6b: % antes % y ahora %', v.clave, v.valor, v_ahora; end if;
  end loop;
  if pg_temp.puerta('/rpc/journal_entry_canonico', 'POST') <> 'pasa' then raise exception 'PRUEBA PERMISOS 6c'; end if;
  raise notice 'PRUEBA PERMISOS 6: la administradora ve lo mismo (asientos %, empresas %).',
    (select valor from _p_antes where clave = 'asientos'), (select valor from _p_antes where clave = 'empresas');
end $$;
reset role;

-- 7 · El informe de accesos ────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare n int;
begin
  select count(*) into n from public.conta_acceso_informe('c01d0000-0000-4000-8000-00000000000d', null, null, 'c01d0000-0000-4000-8000-0000000000e1', 'permisos_cambiados');
  if n <> 3 then raise exception 'PRUEBA PERMISOS 7a: el informe trae % cambios de permisos (3).', n; end if;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000e1", "role": "authenticated"}', true);
do $$ begin
  begin
    perform public.conta_acceso_informe('c01d0000-0000-4000-8000-00000000000d');
    raise exception 'PRUEBA PERMISOS 7b: el informe sin ser administradora.';
  exception when sqlstate '42501' then null; end;
end $$;

-- 8 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261211T0220_a_permisos_puerta.down.sql
\i supabase/vuelta-atras/20261211T0210_a_permisos_cierra.down.sql
\i supabase/vuelta-atras/20261211T0200_a_permisos_anade.down.sql
do $$ begin
  if exists (select 1 from pg_policies where policyname = 'acc_limite') or to_regclass('public.conta_acceso') is not null
     or exists (select 1 from pg_trigger where tgname = 'acc_perfil_guardado') or to_regproc('public.conta_antes_de_cada_peticion') is not null
     or exists (select 1 from pg_roles where rolname = 'authenticator' and array_to_string(rolconfig, ',') ~ 'db_pre_request') then
    raise exception 'PRUEBA PERMISOS 8a: la vuelta atrás deja algo.';
  end if;
  if exists (select 1 from _p_md5 m where md5(pg_get_functiondef(to_regprocedure(m.f))) <> m.h) then
    raise exception 'PRUEBA PERMISOS 8b: no vuelven byte a byte: %', (select string_agg(m.f || ' ' || m.h || '→' || md5(pg_get_functiondef(to_regprocedure(m.f)))
      || ' (respaldo ' || coalesce((select string_agg(r.huella || '@' || r.migracion, ',') from public.funcion_respaldo r where r.firma = m.f), '-') || ')', '; ')
      from _p_md5 m where md5(pg_get_functiondef(to_regprocedure(m.f))) <> m.h);
  end if;
  raise notice 'PRUEBA PERMISOS: todo en verde.';
end $$;
rollback;
