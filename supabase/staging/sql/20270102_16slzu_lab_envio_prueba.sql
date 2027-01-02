-- supabase/staging/sql/20270102_16slzu_lab_envio_prueba.sql
--
-- SOLO STAGING. Prueba de la 20270102T1600 (A1 · bandeja de envíos laborales) y de su vuelta atrás. En ROLLBACK. Todo inventado (T11).
-- Despacho A0 (marca): empresas c1 y c2. Despacho B0 (marca): c3.
-- e1 administrador de A0 · e2 laboral SOLO de c1 (nivel 2) · e6 laboral de c1 solo para leer · e7 trabajador sin perfil · e3 administrador de B0.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '623d946a-a0ce-4f34-8c00-9761dfed8331', '00000000-0000-0000-0000-000000000001', 'f4e1c0b2-0000-4000-8000-000000000000')) then
    raise exception 'PRUEBA A1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20270102T1600_16slzu_lab_envio.sql
\i supabase/vuelta-atras/20270102T1600_16slzu_lab_envio.down.sql
do $$ begin
  if exists (select 1 from pg_class where relname like 'lab\_envio%' and relnamespace = 'public'::regnamespace)
     or exists (select 1 from pg_proc where proname ~ '^_?lab_envio' and pronamespace = 'public'::regnamespace)
     or exists (select 1 from public.conta_acceso_recurso where recurso like 'lab\_envio%') then raise exception 'PRUEBA A1: la vuelta atrás deja algo.'; end if;
end $$;
\i supabase/migrations/20270102T1600_16slzu_lab_envio.sql
\i supabase/migrations/20270102T1600_16slzu_lab_envio.sql

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
create function pg_temp.i(n text) returns uuid language sql immutable as $$ select ('a1a10000-0000-4000-8000-' || lpad(n, 12, '0'))::uuid $$;
insert into public.accounts (id, name, slug, product_brand) values (pg_temp.i('a0'), 'Despacho de Prueba A1', 'prueba-a1', 'sumied'), (pg_temp.i('b0'), 'Otro Despacho de Prueba A1', 'prueba-a1-b', 'sumied');
insert into public.company (id, account_id, legal_name, tax_id, is_active) values
  (pg_temp.i('c1'), pg_temp.i('a0'), 'Empresa A Inventada, S.L.', 'B00000111', true), (pg_temp.i('c2'), pg_temp.i('a0'), 'Empresa B Inventada, S.L.', 'B00000222', true),
  (pg_temp.i('c3'), pg_temp.i('b0'), 'Empresa del Otro Despacho, S.L.', 'B00000333', true);
insert into auth.users (id, email) select pg_temp.i(n), n || '@prueba-a1.example' from unnest(array['e1','e2','e3','e6','e7']) n;
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  (pg_temp.i('e1'), pg_temp.i('a0'), 'admin', true, 'Admin A'), (pg_temp.i('e2'), pg_temp.i('a0'), 'worker', true, 'Laboral c1'),
  (pg_temp.i('e3'), pg_temp.i('b0'), 'admin', true, 'Admin B'), (pg_temp.i('e6'), pg_temp.i('a0'), 'worker', true, 'Laboral lee'), (pg_temp.i('e7'), pg_temp.i('a0'), 'worker', true, 'Trabajador');
insert into public.conta_acceso (account_id, user_id, perfil, modulos, todas_empresas, empresas) values
  (pg_temp.i('a0'), pg_temp.i('e2'), 'laboral', '{"personal": 2}', false, array[pg_temp.i('c1')]),
  (pg_temp.i('a0'), pg_temp.i('e6'), 'laboral', '{"personal": 1}', false, array[pg_temp.i('c1')]);
insert into public.employees (id, account_id, company_id, name, active) values (pg_temp.i('11'), pg_temp.i('a0'), pg_temp.i('c1'), 'Persona Inventada 1', true);

-- Quien llama: una persona (con su rol) o el servidor.
create function pg_temp.como(p_user text, p_sql text) returns jsonb language plpgsql as $$
declare r jsonb; v_rol text := case when p_user = 'servidor' then 'service_role' else 'authenticated' end;
begin
  if p_user <> 'servidor' then perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.i(p_user), 'role', 'authenticated')::text, true); end if;
  perform set_config('role', v_rol, true);
  begin execute p_sql into r; exception when others then perform set_config('role', 'none', true); perform set_config('request.jwt.claims', '{"role":"service_role"}', true); raise; end;
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  return r;
end $$;
create function pg_temp.falla(p_user text, q text, con text) returns void language plpgsql as $$
begin
  begin
    if p_user = 'base' then execute q; else perform pg_temp.como(p_user, q); end if;
  exception when others then
    if position(con in sqlerrm) > 0 then raise notice 'ok · rechazado: %', sqlerrm; return; end if;
    raise exception 'FALLA: falló con «%», no con «%»: %', sqlerrm, con, q;
  end;
  raise exception 'FALLA: no falló, se esperaba «%»: %', con, q;
end $$;
create function pg_temp.igual(p_que text, a text, b text) returns void language plpgsql as $$
begin
  if a is distinct from b then raise exception 'PRUEBA A1 · %: salió «%» y se esperaba «%»', p_que, a, b; end if;
  raise notice 'ok · % = %', p_que, a;
end $$;
create function pg_temp.estado(p uuid) returns text language sql as $$ select estado from public.lab_envio where id = p $$;
create function pg_temp.confirmar(p_user text, p uuid) returns void language plpgsql as $$
begin perform pg_temp.como(p_user, format('select public.lab_envio_confirmar(%L, %L)', p, (select huella from public.lab_envio where id = p))); end $$;
create function pg_temp.salir(p uuid) returns int language sql as $$ select (pg_temp.como('servidor', format('select public.lab_envio_salir(%L, %L)', p, pg_temp.i('e1'))) ->> 'intento')::int $$;
create function pg_temp.volver(p uuid, p_intento int, p_res text) returns text language sql as $$
  select pg_temp.como('servidor', format('select public.lab_envio_volver(%L, %s, %L, %L, %L, %L)', p, p_intento, pg_temp.i('e1'), p_res, 'Texto de la respuesta', 'REF1')) ->> 'estado' $$;
create function pg_temp.probar(p_user text, p_emp text, p_esc text) returns uuid language sql as $$
  select (pg_temp.como(p_user, format('select public.lab_envio_probar(%L, %L, %L)', pg_temp.i(p_emp), 'cambio_cno', p_esc)) ->> 'id')::uuid $$;

-- ── Nadie entra por la tabla, ni a lo del servidor ──
do $$ declare t text; begin
  foreach t in array array['lab_envio', 'lab_envio_paso', 'lab_envio_puerta', 'lab_envio_tramite'] loop
    perform pg_temp.falla('e1', format('select to_jsonb(x) from public.%I x limit 1', t), 'permission denied');
    perform pg_temp.falla('servidor', format('update public.%I set %I = %I', t, case when t = 'lab_envio_tramite' then 'nombre' when t = 'lab_envio_paso' then 'texto' else 'tramite' end,
      case when t = 'lab_envio_tramite' then 'nombre' when t = 'lab_envio_paso' then 'texto' else 'tramite' end), 'permission denied');
  end loop;
  perform pg_temp.falla('e1', format('select public.lab_envio_salir(%L, %L)', gen_random_uuid(), pg_temp.i('e1')), 'permission denied');
  perform pg_temp.falla('e1', format('select to_jsonb(public._lab_envio_preparar(%L, %L, %L, %L, %L))', pg_temp.i('c1'), 'alta', 'x', 'x', '{}'), 'permission denied');
end $$;

-- ── De verdad: la puerta nace cerrada y no la salta ni el servidor ──
do $$
declare r uuid; v uuid; n int; h text;
begin
  r := public._lab_envio_preparar(pg_temp.i('c1'), 'cambio_cno', 'cno:11', 'Persona Inventada 1', '{"cno": "5110"}', pg_temp.i('11'), date '2027-02-01');
  perform pg_temp.igual('nace', pg_temp.estado(r), 'preparado');
  perform pg_temp.igual('la persona', (select persona from public.lab_envio where id = r), 'Persona Inventada 1');
  perform pg_temp.igual('no hay ninguna puerta', (select count(*)::text from public.lab_envio_puerta), '0');
  h := (select huella from public.lab_envio where id = r);
  perform pg_temp.falla('e1', format('select public.lab_envio_confirmar(%L, %L)', r, h), 'ENVIO_PUERTA_CERRADA');
  perform pg_temp.falla('base', format('update public.lab_envio set estado = ''confirmado'' where id = %L', r), 'ENVIO_PUERTA_CERRADA');
  perform pg_temp.falla('base', format('update public.lab_envio set pruebas = true, escenario = ''aceptado'' where id = %L', r), 'ENVIO_YA_CONFIRMADO');
  perform pg_temp.falla('base', format('update public.lab_envio set estado = ''aceptado'' where id = %L', r), 'ENVIO_PASO_IMPOSIBLE');
  perform pg_temp.falla('base', format('delete from public.lab_envio where id = %L', r), 'ENVIO_NO_SE_BORRA');
  perform pg_temp.falla('servidor', format('select public.lab_envio_salir(%L, %L)', r, pg_temp.i('e1')), 'ENVIO_CAMBIADO');
  -- Prepararlo otra vez lo pone al día, no lo repite
  v := public._lab_envio_preparar(pg_temp.i('c1'), 'cambio_cno', 'cno:11', 'Persona Inventada 1', '{"cno": "9310"}', pg_temp.i('11'), date '2027-02-01');
  perform pg_temp.igual('el mismo', v::text, r::text);
  perform pg_temp.falla('base', format('select public._lab_envio_preparar(%L, %L, %L, %L, %L, %L)', pg_temp.i('c2'), 'alta', 'x', 'x', '{}', pg_temp.i('11')), 'ENVIO_PERSONA_DE_OTRA_EMPRESA');

  -- Con la puerta abierta SOLO para ese trámite y esa empresa
  insert into public.lab_envio_puerta (account_id, company_id, tramite, autorizado_por) values (pg_temp.i('a0'), pg_temp.i('c1'), 'cambio_cno', 'Prueba');
  perform pg_temp.falla('e1', format('select public.lab_envio_confirmar(%L, %L)', r, h), 'ENVIO_CAMBIADO');   -- la huella de lo de antes
  perform pg_temp.confirmar('e1', r);
  perform pg_temp.falla('base', format('update public.lab_envio set contenido = ''{"cno": "0000"}'' where id = %L', r), 'ENVIO_YA_CONFIRMADO');
  perform pg_temp.falla('base', format('select public._lab_envio_preparar(%L, %L, %L, %L, %L, %L)', pg_temp.i('c1'), 'cambio_cno', 'cno:11', 'x', '{}', pg_temp.i('11')), 'ENVIO_YA_EN_MARCHA');
  -- Se cierra después de confirmar: no sale
  update public.lab_envio_puerta set cerrada_en = now();
  perform pg_temp.falla('servidor', format('select public.lab_envio_salir(%L, %L)', r, pg_temp.i('e1')), 'ENVIO_PUERTA_CERRADA');
  update public.lab_envio_puerta set cerrada_en = null;
  n := pg_temp.salir(r);
  perform pg_temp.igual('al salir, antes de saber nada', pg_temp.estado(r), 'no_se_sabe');
  perform pg_temp.falla('servidor', format('select public.lab_envio_salir(%L, %L)', r, pg_temp.i('e1')), 'ENVIO_CAMBIADO');
  perform pg_temp.falla('e1', format('select public.lab_envio_aclarar(%L, false, %L)', r, 'Mirado'), 'ENVIO_SALIENDO');
  -- Ya fuera, la respuesta se apunta aunque se cierre la puerta
  update public.lab_envio_puerta set cerrada_en = now();
  perform pg_temp.igual('recogido', pg_temp.volver(r, n, 'enviado'), 'enviado');
  perform pg_temp.igual('una consulta sin respuesta no lo cambia', pg_temp.volver(r, n, 'no_se_sabe'), 'enviado');
  perform pg_temp.igual('aceptado', pg_temp.volver(r, n, 'aceptado'), 'aceptado');
  perform pg_temp.falla('servidor', format('select public.lab_envio_volver(%L, %s, null, %L, %L)', r, n, 'rechazado', 'Tarde'), 'ENVIO_CAMBIADO');
  perform pg_temp.falla('e1', format('select public.lab_envio_anular(%L, %L)', r, 'Ya no'), 'ENVIO_CAMBIADO');
  -- Un corte de verdad: pasados cinco minutos, una persona lo aclara
  update public.lab_envio_puerta set cerrada_en = null;
  r := public._lab_envio_preparar(pg_temp.i('c1'), 'cambio_cno', 'cno:12', 'Otra', '{"cno": "1"}');
  perform pg_temp.confirmar('e1', r); n := pg_temp.salir(r);
  update public.lab_envio set salio_en = now() - interval '6 minutes' where id = r;
  perform pg_temp.como('e1', format('select public.lab_envio_aclarar(%L, true, %L)', r, 'Consta con su justificante'));
  perform pg_temp.igual('consta', pg_temp.estado(r), 'enviado');
end $$;

-- ── Las pruebas: el camino entero con la puerta cerrada ──
update public.lab_envio_puerta set cerrada_en = now();
do $$
declare p uuid; n int; r jsonb;
begin
  p := pg_temp.probar('e2', 'c1', 'aceptado');
  perform pg_temp.falla('e1', format('select public.lab_envio_confirmar(%L, %L)', p, 'otra'), 'ENVIO_CAMBIADO');
  perform pg_temp.confirmar('e2', p);
  perform pg_temp.igual('puedo mandarlo', pg_temp.como('e2', format('select public.lab_envio_puedo(%L)', p)) ->> 'pruebas', 'true');
  n := pg_temp.salir(p);
  perform pg_temp.falla('servidor', format('select public.lab_envio_volver(%L, %s, null, %L, %L)', p, n + 1, 'aceptado', 'x'), 'ENVIO_CAMBIADO');
  perform pg_temp.igual('no llegó a salir', pg_temp.volver(p, n, 'no_salio'), 'confirmado');
  n := pg_temp.salir(p);
  perform pg_temp.igual('segundo intento', n::text, '2');
  perform pg_temp.igual('no consta', pg_temp.volver(p, n, 'no_consta'), 'no_se_sabe');
  perform pg_temp.falla('e2', format('select public.lab_envio_aclarar(%L, false, %L)', p, '  '), 'ENVIO_SIN_MOTIVO');
  perform pg_temp.como('e2', format('select public.lab_envio_aclarar(%L, false, %L)', p, 'Mirado en la web'));
  perform pg_temp.igual('vuelve a prepararse', pg_temp.estado(p), 'preparado');
  perform pg_temp.confirmar('e2', p); n := pg_temp.salir(p);
  perform pg_temp.igual('rechazado', pg_temp.volver(p, n, 'rechazado'), 'rechazado');
  r := pg_temp.como('e6', format('select public.lab_envio_ver(%L)', p));
  perform pg_temp.igual('todo lo que le ha pasado', jsonb_array_length(r -> 'pasos')::text, '10');
  perform pg_temp.igual('quién', r -> 'pasos' -> 0 ->> 'quien', 'Laboral c1');
  p := pg_temp.probar('e1', 'c2', 'tarda');
  perform pg_temp.falla('e1', format('select public.lab_envio_anular(%L, null)', p), 'ENVIO_SIN_MOTIVO');
  perform pg_temp.como('e1', format('select public.lab_envio_anular(%L, %L)', p, 'Era para probar'));
  perform pg_temp.igual('anulado', pg_temp.estado(p), 'anulado');

  -- ── Quién ve y quién toca ──
  perform pg_temp.igual('e1 ve las dos pruebas', jsonb_array_length(pg_temp.como('e1', 'select public.lab_envios(true)') -> 'filas')::text, '2');
  perform pg_temp.igual('e2, la de su empresa', jsonb_array_length(pg_temp.como('e2', 'select public.lab_envios(true)') -> 'filas')::text, '1');
  perform pg_temp.igual('las de verdad, aparte', jsonb_array_length(pg_temp.como('e1', 'select public.lab_envios()') -> 'filas')::text, '2');
  perform pg_temp.igual('e6 lee y no toca', pg_temp.como('e6', 'select public.lab_envios()') ->> 'puede', 'false');
  perform pg_temp.igual('el otro despacho, nada', jsonb_array_length(pg_temp.como('e3', 'select public.lab_envios(true)') -> 'filas')::text, '0');
  perform pg_temp.falla('e7', 'select public.lab_envios()', 'NO_AUTORIZADO');
  perform pg_temp.falla('e3', format('select public.lab_envio_ver(%L)', p), 'NO_AUTORIZADO');
  perform pg_temp.falla('e2', format('select public.lab_envio_ver(%L)', p), 'NO_AUTORIZADO');
  perform pg_temp.falla('e6', format('select public.lab_envio_probar(%L, %L, %L)', pg_temp.i('c1'), 'alta', 'tarda'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e1', format('select public.lab_envio_probar(%L, %L, %L)', pg_temp.i('c3'), 'alta', 'tarda'), 'NO_AUTORIZADO');
  perform pg_temp.falla('e1', format('select public.lab_envio_probar(%L, %L, null)', pg_temp.i('c1'), 'alta'), 'DATOS_MAL_FORMADOS');
end $$;

-- ── Como entra la app, sin ayudas ──
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.i('e1'), 'role', 'authenticated')::text, true);
set local role authenticated;
select jsonb_array_length(public.lab_envios(true) -> 'tramites') as tramites;
reset role;

-- ── La vuelta atrás no borra lo presentado ──
savepoint antes;
\set ON_ERROR_STOP 0
\i supabase/vuelta-atras/20270102T1600_16slzu_lab_envio.down.sql
rollback to savepoint antes;
\set ON_ERROR_STOP 1
select pg_temp.igual('la bandeja sigue', (select count(*)::text from public.lab_envio), '4');
rollback;
