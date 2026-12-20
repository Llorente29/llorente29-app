-- supabase/staging/sql/20261220_alt7e_lista_rapida_y_salida_a_mano_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de ALT7e (20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano). Todo en una transacción con
-- ROLLBACK: nada queda. Con la asesoría de la semilla P01 (…a0; su administradora …a1) y códigos y datos INVENTADOS (T11).
-- Nombra lo que cambia: public.conta_despacho_erp10_casar y public.conta_alta_bloque_revisar_cuadre.
--
--   a · casar: una lista de 1.600 empresas cabe en 8 s (la primera vez, todas nuevas) y la segunda vez también (todas ya estaban)
--   b · casar: la segunda vez casa por NIF (cambia el nombre de una: 1 cambiada, 0 nuevas), por código sin NIF, y marca la que ya no sale
--   c · revisar_cuadre: la primera noche cuadra con los 4 libros → NO se enciende: sigue en prueba, con su cuadre y el texto de «Pasar a salida real»
--   d · no cuadra → como antes: en prueba con cuadre_<libro>
--   e · el correo dice que esperan a un administrador; el botón «Pasar a salida real» (administrador) la enciende
--   f · vuelta atrás: vuelven las dos de antes

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT7e: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA ALT7e: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
  if to_regprocedure('public.conta_alta_bloque_revisar_cuadre(timestamptz)') is null or to_regprocedure('public.conta_despacho_erp10_casar(uuid,jsonb,uuid)') is null then
    raise exception 'PRUEBA ALT7e: faltan E7b y ALT7c2 delante.';
  end if;
end $$;

\i supabase/migrations/20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano.sql

create temp table _t (k text primary key, v text);
grant all on _t to public;

-- a / b ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- 1.600 empresas inventadas (códigos 80001…81600). La 80004 sin NIF (casa por código).
create temp table _lista as
select jsonb_agg(jsonb_build_object('codigo', g::text, 'nif', case when g = 80004 then null else 'X00' || g || 'Z' end,
                                    'nombre', 'PRUEBA ALT7e ' || g, 'contabilidad', 'directa', 'alta', '2020-01-01') order by g) as l
  from generate_series(80001, 81600) g;
create temp table _r (n int primary key, r jsonb);
set local statement_timeout = '8s';
insert into _r select 1, public.conta_despacho_erp10_casar('d5ac0000-0000-4000-8000-0000000000a0', (select l from _lista), 'd5ac0000-0000-4000-8000-0000000000a1');
-- La segunda: la 80002 cambia de nombre y la 80003 ya no sale.
insert into _r select 2, public.conta_despacho_erp10_casar('d5ac0000-0000-4000-8000-0000000000a0',
  (select jsonb_agg(case when e ->> 'codigo' = '80002' then e || '{"nombre":"PRUEBA ALT7e otro nombre"}' else e end)
     from _lista, jsonb_array_elements(l) e where e ->> 'codigo' <> '80003'), 'd5ac0000-0000-4000-8000-0000000000a1');
set local statement_timeout = '120s';
do $$ declare v1 jsonb := (select r from _r where n = 1); v2 jsonb := (select r from _r where n = 2); v_n int; begin
  raise notice 'casar 1: %', v1; raise notice 'casar 2: %', v2;
  if (v1 ->> 'total')::int <> 1600 or (v1 ->> 'nuevas')::int <> 1600 - (select count(*) from public.conta_despacho_empresa d
       where d.account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and d.codigo ~ '^8[01][0-9]{3}$' and d.creado_en < now()) then
    raise exception 'PRUEBA ALT7e · a: la primera debía dar 1.600 y crear las que faltaban: %', v1; end if;
  if (v2 ->> 'total')::int <> 1599 or (v2 ->> 'nuevas')::int <> 0 or (v2 ->> 'cambiadas')::int <> 1 or (v2 ->> 'faltan')::int <> 1 then
    raise exception 'PRUEBA ALT7e · b: la segunda debía dar 1.599, 0 nuevas, 1 cambiada (por NIF) y 1 que falta: %', v2; end if;
  select count(*) into v_n from public.conta_despacho_empresa d where d.account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and d.codigo ~ '^8[01][0-9]{3}$';
  if v_n <> 1600 then raise exception 'PRUEBA ALT7e · b: debía haber 1.600 filas, una por código, y hay %.', v_n; end if;
  if (select d.erp10 ->> 'nombre' from public.conta_despacho_empresa d where d.account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and d.codigo = '80002') <> 'PRUEBA ALT7e otro nombre' then
    raise exception 'PRUEBA ALT7e · b: la 80002 no se actualizó por NIF.'; end if;
  if (select d.erp10_falta_desde from public.conta_despacho_empresa d where d.account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and d.codigo = '80003') is null then
    raise exception 'PRUEBA ALT7e · b: la 80003 no quedó marcada como «ya no sale».'; end if;
  if (select d.erp10_falta_desde from public.conta_despacho_empresa d where d.account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and d.codigo = '80004') is not null then
    raise exception 'PRUEBA ALT7e · b: la 80004 (sin NIF) debía casar por código.'; end if;
end $$;

-- c / d / e ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
insert into public.conta_semaforo_autonomo (account_id, codigo, nombre, nif, tipo_contabilidad, lectura, leido_en)
select 'd5ac0000-0000-4000-8000-0000000000a0', g::text, 'PRUEBA ALT7e ' || g, 'X00' || g || 'Z', 1,
       jsonb_build_object('actividad', jsonb_build_object('ejercicio', 2026, 'tramo', 2, 'movimientos', (g - 9400) * 10)), now() - interval '1 day'
  from generate_series(9401, 9402) g;
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare v_x jsonb; begin
  v_x := public.conta_alta_bloque_crear('d5ac0000-0000-4000-8000-0000000000a0',
    '[{"codigo":"9401","regimen":"simplificada"},{"codigo":"9402","regimen":"simplificada"}]', 'Dar de alta 2');
  insert into _t values ('lote', v_x ->> 'lote_id');
end $$;
set local request.jwt.claims = '{"role":"service_role"}';
do $$ declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_c uuid; v_it record; begin
  for v_it in select * from public.conta_alta_bloque_item where lote_id = (select v::uuid from _t where k = 'lote') order by orden loop
    insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_d, 'PRUEBA ALT7e ' || v_it.codigo, 'PRUEBA ALT7e ' || v_it.codigo, 'X00' || v_it.codigo || 'Z') returning id into v_c;
    insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, libro_sola, en_prueba_item)
      values (v_c, v_d, false, v_it.codigo, 8, '2026-01-01', false, v_it.id);
    update public.conta_alta_bloque_item set estado = 'en_prueba', company_id = v_c, alta_en = '2026-12-20 00:30:00+01', noche_cuadre = '2026-12-21',
           pasos = '{"alta":{"ok":true,"n":1},"recibidas":{"ok":true,"n":1},"ingresos":{"ok":true,"n":1},"bienes":{"ok":true,"n":0}}'::jsonb where id = v_it.id;
    insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
      values (v_d, v_c, 'emitida', 2026, 1, 1, gen_random_uuid(), 'nueva');
    insert into _t values ('c' || v_it.codigo, v_c::text), ('i' || v_it.codigo, v_it.id::text);
  end loop;
  -- 9401 cuadra con los 4 libros; 9402 no cuadra (recibida).
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, niveles, libros, estado, diferencias, empezado_en)
    select v_d, v::uuid, '2026-12-21', 'noche', '{1,2}', array['emitida','recibida','otro_ingreso','otro_gasto'], 'cuadra', 0, '2026-12-21 03:10:00+01' from _t where k = 'c9401';
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, niveles, libros, estado, diferencias, empezado_en)
    select v_d, v::uuid, '2026-12-21', 'noche', '{1,2}', array['emitida','recibida','otro_ingreso','otro_gasto'], 'no_cuadra', 2, '2026-12-21 03:10:00+01' from _t where k = 'c9402';
  insert into public.conta_erp10_cuadre_diferencia (account_id, company_id, clave, nivel, libro, ejercicio, campo, gravedad, vista_desde, vista_ultima)
    select v_d, v::uuid, 'k' || g, 1, 'recibida', 2026, 'base', 3, '2026-12-21', '2026-12-21' from _t, generate_series(1, 2) g where k = 'c9402';
end $$;

set local request.jwt.claims = '';
do $$ declare v_r jsonb; v_x record; v_m text; begin
  v_r := public.conta_alta_bloque_revisar_cuadre('2026-12-22 06:10:00+00');
  raise notice 'revisión: %', v_r;
  if (v_r ->> 'encendidas')::int <> 0 or (v_r ->> 'cuadran')::int <> 1 or (v_r ->> 'con_diferencias')::int <> 1 then
    raise exception 'PRUEBA ALT7e · c: debía dar 0 encendidas, 1 que cuadra y 1 con diferencias: %', v_r; end if;
  -- c · la 9401: la salida sigue apagada y en prueba; el ítem en prueba con su cuadre y el texto.
  select s.encendida, s.en_prueba_item into v_x from public.conta_erp10_salida_empresa s where s.company_id = (select v::uuid from _t where k = 'c9401');
  if v_x.encendida or v_x.en_prueba_item is null then raise exception 'PRUEBA ALT7e · c: la salida de la 9401 NO debía encenderse sola.'; end if;
  select estado, cuadre_id, cuadre_estado, causa_texto into v_x from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9401');
  if v_x.estado <> 'en_prueba' or v_x.cuadre_id is null or v_x.cuadre_estado <> 'cuadra' or v_x.causa_texto !~ 'Pasar a salida real' then
    raise exception 'PRUEBA ALT7e · c: el ítem 9401 debía quedar en prueba con su cuadre: %', v_x; end if;
  -- d · la 9402: en prueba con cuadre_recibida.
  if (select causa from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9402')) <> 'cuadre_recibida' then
    raise exception 'PRUEBA ALT7e · d: la 9402 debía quedar con cuadre_recibida.'; end if;
  -- e · el correo.
  select min(message) into v_m from public.system_alert_queue where debounce_kind = 'alta_bloque_noche-' || (select v from _t where k = 'lote') || '-2026-12-22';
  raise notice 'correo: %', v_m;
  if v_m !~ '1 cuadran al céntimo y esperan a que un administrador' or v_m ~ 'ya salen' then raise exception 'PRUEBA ALT7e · e: el correo no lo dice bien: %', v_m; end if;
  -- Una segunda revisión no la vuelve a tocar.
  v_r := public.conta_alta_bloque_revisar_cuadre('2026-12-23 06:10:00+00');
  if (v_r ->> 'cuadran')::int <> 0 then raise exception 'PRUEBA ALT7e · c: la segunda revisión volvió a contarla: %', v_r; end if;
end $$;

-- e · el botón «Pasar a salida real», de la administradora: ahora sí.
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ begin perform public.conta_alta_bloque_encender((select v::uuid from _t where k = 'i9401')); end $$;
set local request.jwt.claims = '{"role":"service_role"}';
do $$ begin
  if not (select encendida from public.conta_erp10_salida_empresa where company_id = (select v::uuid from _t where k = 'c9401'))
     or (select estado from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9401')) <> 'en_salida' then
    raise exception 'PRUEBA ALT7e · e: el botón no la pasó a salida real.'; end if;
end $$;

-- f · vuelta atrás.
\i supabase/vuelta-atras/20261220T0200_shmywd_alt7e_lista_rapida_y_salida_a_mano.down.sql
do $$ begin
  if (select prosrc from pg_proc where oid = 'public.conta_despacho_erp10_casar(uuid,jsonb,uuid)'::regprocedure) ~ '_casar_previas'
     or (select prosrc from pg_proc where oid = 'public.conta_alta_bloque_revisar_cuadre(timestamptz)'::regprocedure) ~ 'v_cuadran_hoy' then
    raise exception 'PRUEBA ALT7e · f: la vuelta atrás no devolvió las dos de antes.'; end if;
end $$;
\echo 'PRUEBA ALT7e: todo bien (se deshace).'
rollback;
