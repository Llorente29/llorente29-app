-- supabase/staging/sql/20261219_alt7c2_alta_en_bloque_noche_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de ALT7c2 (20261219T2100_c2x7q4_alt7c2_alta_en_bloque_noche). Todo en una transacción con ROLLBACK:
-- nada queda. Con la asesoría de la semilla P01 (…a0; su administradora …a1) y códigos y datos INVENTADOS (T11).
-- Nombra lo añadido: public.conta_alta_bloque_despertar y public.conta_alta_bloque_revisar_cuadre.
--
--   a · despertar: sin ningún ítem que reservar (todos en prueba) sale sin hacer nada (ni lee el Vault ni llama a la edge) y no la puede llamar un usuario
--   b · revisar_cuadre: solo service_role; fuera de las 07:xx de Madrid no hace nada
--   c · la primera noche válida cuadra con los 4 libros → la salida se enciende sola (en_prueba_item fuera, libro_sola intacto) y el ítem pasa a en_salida
--   d · no cuadra → se queda en prueba con cuadre_<libro> (el libro con más diferencias); no se enciende; una noche posterior limpia NO la enciende
--   e · no_se_pudo no cuenta: se espera; a la tercera noche, «no se ha podido cuadrar en 3 noches»; cuadra con 3 libros → no se enciende
--   f · sin documentos de ERP10: se queda en prueba con «No hay nada que cuadrar»
--   g · encendida a mano en Ajustes → el ítem pasa a en_salida tal cual
--   h · el freno por cuadre_*: lote de 5 con 1 que no cuadra → frenado (el 10 % manda); una vez
--   i · el correo: uno por lote y noche, sin nombres ni importes, y dos llamadas seguidas no lo repiten

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT7c2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA ALT7c2: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;

-- El semáforo (SEM1a), ALT7a, ALT7b y, por último, la que se prueba.
\i supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql
\i supabase/migrations/20261219T1850_pehk3v_alt7a_alta_en_bloque.sql
\i supabase/migrations/20261219T2000_h5m0cn_alt7b_alta_en_bloque_en_caliente.sql
\i supabase/migrations/20261219T2100_c2x7q4_alt7c2_alta_en_bloque_noche.sql
set local statement_timeout = '120s';

create temp table _t (k text primary key, v text);
grant all on _t to public;

-- Cinco autónomos en el semáforo (9301…9305) y cinco empresas inventadas con su salida EN PRUEBA por su ítem.
insert into public.conta_semaforo_autonomo (account_id, codigo, nombre, nif, tipo_contabilidad, lectura, leido_en)
select 'd5ac0000-0000-4000-8000-0000000000a0', g::text, 'PRUEBA ALT7c2 ' || g, 'X00' || g || 'Z', 1,
       jsonb_build_object('actividad', jsonb_build_object('ejercicio', 2026, 'tramo', 2, 'movimientos', (g - 9300) * 10)), now() - interval '1 day'
  from generate_series(9301, 9305) g;

set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare v_x jsonb; begin
  v_x := public.conta_alta_bloque_crear('d5ac0000-0000-4000-8000-0000000000a0',
    '[{"codigo":"9301","regimen":"simplificada"},{"codigo":"9302","regimen":"simplificada"},{"codigo":"9303","regimen":"simplificada"},{"codigo":"9304","regimen":"simplificada"},{"codigo":"9305","regimen":"simplificada"}]', 'Dar de alta 5');
  insert into _t values ('lote', v_x ->> 'lote_id');
end $$;
set local request.jwt.claims = '{"role":"service_role"}';
do $$ declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_c uuid; v_it record; begin
  for v_it in select * from public.conta_alta_bloque_item where lote_id = (select v::uuid from _t where k = 'lote') order by orden loop
    insert into public.company (account_id, legal_name, trade_name, tax_id) values (v_d, 'PRUEBA ALT7c2 ' || v_it.codigo, 'PRUEBA ALT7c2 ' || v_it.codigo, 'X00' || v_it.codigo || 'Z') returning id into v_c;
    insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, libro_sola, en_prueba_item)
      values (v_c, v_d, false, v_it.codigo, 8, '2026-01-01', false, v_it.id);
    -- Un documento de ERP10 por empresa (salvo la 9305: «sin documentos») para que «hay algo que cuadrar».
    update public.conta_alta_bloque_item set estado = 'en_prueba', company_id = v_c, alta_en = '2026-12-20 00:30:00+01', noche_cuadre = '2026-12-21',
           pasos = '{"alta":{"ok":true,"n":1},"recibidas":{"ok":true,"n":1},"ingresos":{"ok":true,"n":1},"bienes":{"ok":true,"n":0}}'::jsonb where id = v_it.id;
    insert into _t values ('c' || v_it.codigo, v_c::text), ('i' || v_it.codigo, v_it.id::text);
  end loop;
end $$;

-- a ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Sin nada que reservar (todo en prueba): sale sin hacer nada. Un usuario no puede llamarla.
do $$ begin perform public.conta_alta_bloque_despertar(); end $$;
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
set local role authenticated;
do $$ begin
  begin perform public.conta_alta_bloque_despertar(); raise exception 'PRUEBA ALT7c2 · a: un usuario no debía poder despertar.';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local request.jwt.claims = '{"role":"service_role"}';

-- b ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
set local role authenticated;
do $$ begin
  begin perform public.conta_alta_bloque_revisar_cuadre('2026-12-21 06:10:00+00'); raise exception 'PRUEBA ALT7c2 · b: un usuario no debía poder revisar.';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
-- El cron no lleva sesión (sin claims): tiene que poder ejecutarla.
set local request.jwt.claims = '';
do $$ declare v_r jsonb; begin
  v_r := public.conta_alta_bloque_revisar_cuadre('2026-12-21 08:10:00+00'); -- 09:10 en Madrid: no es la hora
  if (v_r ->> 'hecho')::boolean then raise exception 'PRUEBA ALT7c2 · b: fuera de las 07:xx hizo algo.'; end if;
end $$;

set local request.jwt.claims = '{"role":"service_role"}';
-- Datos de ERP10 para las cuatro primeras (el documento que hace que haya algo que cuadrar); la 9305 no tiene (f).
do $$ declare v_x record; begin
  for v_x in select v::uuid as company_id from _t where k in ('c9301', 'c9302', 'c9303', 'c9304') loop
    insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como)
      values ('d5ac0000-0000-4000-8000-0000000000a0', v_x.company_id, 'emitida', 2026, 1, 1, gen_random_uuid(), 'nueva');
  end loop;
end $$;

-- Las pasadas de noche (inventadas): 9301 cuadra con los 4 libros el 21; 9302 no cuadra el 21 (recibida 2, emitida 1) y cuadra el 22;
-- 9303 no se pudo el 21 y el 22; 9304 «cuadra» el 21 pero sin el libro otro_gasto.
do $$ declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_c uuid; begin
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, niveles, libros, estado, diferencias, empezado_en)
    select v_d, v::uuid, '2026-12-21', 'noche', '{1,2}', array['emitida','recibida','otro_ingreso','otro_gasto','modelo303','modelo130'], 'cuadra', 0, '2026-12-21 03:10:00+01' from _t where k = 'c9301';
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, niveles, libros, estado, diferencias, empezado_en)
    select v_d, v::uuid, '2026-12-21', 'noche', '{1,2}', array['emitida','recibida','otro_ingreso','otro_gasto'], 'no_cuadra', 3, '2026-12-21 03:10:00+01' from _t where k = 'c9302';
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, niveles, libros, estado, diferencias, empezado_en)
    select v_d, v::uuid, '2026-12-22', 'noche', '{1,2}', array['emitida','recibida','otro_ingreso','otro_gasto'], 'cuadra', 0, '2026-12-22 03:10:00+01' from _t where k = 'c9302';
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, niveles, libros, estado, motivo, empezado_en)
    select v_d, v::uuid, n, 'noche', '{}', '{}', 'no_se_pudo', 'ERP10 tardó', (n::text || ' 03:10:00+01')::timestamptz from _t, (values ('2026-12-21'::date), ('2026-12-22'::date)) x(n) where k = 'c9303';
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, niveles, libros, estado, diferencias, empezado_en)
    select v_d, v::uuid, '2026-12-21', 'noche', '{1,2}', array['emitida','recibida','otro_ingreso'], 'cuadra', 0, '2026-12-21 03:10:00+01' from _t where k = 'c9304';
  -- Las diferencias abiertas de la 9302 (nivel 1): recibida 2 y emitida 1 → la causa es cuadre_recibida.
  insert into public.conta_erp10_cuadre_diferencia (account_id, company_id, clave, nivel, libro, ejercicio, campo, gravedad, vista_desde, vista_ultima)
    select v_d, v::uuid, 'k' || g, 1, case when g <= 2 then 'recibida' else 'emitida' end, 2026, 'base', 3, '2026-12-21', '2026-12-21' from _t, generate_series(1, 3) g where k = 'c9302';
end $$;

-- c / d / e / f · La primera revisión (07:10 de Madrid del 22/12).
do $$ declare v_r jsonb; begin
  v_r := public.conta_alta_bloque_revisar_cuadre('2026-12-22 06:10:00+00');
  raise notice 'revisión 1: %', v_r;
  if (v_r ->> 'encendidas')::int <> 1 then raise exception 'PRUEBA ALT7c2 · c: debía encender 1 y encendió %.', v_r ->> 'encendidas'; end if;
  if (v_r ->> 'con_diferencias')::int <> 2 then raise exception 'PRUEBA ALT7c2 · d: debían quedar 2 con diferencias y quedaron %.', v_r ->> 'con_diferencias'; end if;
end $$;
do $$ declare v_x record; begin
  -- c · la 9301: encendida, sin marca de prueba, libro_sola intacto; el ítem en_salida con su cuadre.
  select s.encendida, s.en_prueba_item, s.libro_sola into v_x from public.conta_erp10_salida_empresa s where s.company_id = (select v::uuid from _t where k = 'c9301');
  if not v_x.encendida or v_x.en_prueba_item is not null or v_x.libro_sola then raise exception 'PRUEBA ALT7c2 · c: la salida de la 9301 no quedó encendida y limpia.'; end if;
  if (select estado from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9301')) <> 'en_salida' then raise exception 'PRUEBA ALT7c2 · c: el ítem no pasó a en_salida.'; end if;
  -- d · la 9302: se queda en prueba con cuadre_recibida; la noche limpia del 22 NO la enciende.
  select s.encendida, s.en_prueba_item into v_x from public.conta_erp10_salida_empresa s where s.company_id = (select v::uuid from _t where k = 'c9302');
  if v_x.encendida or v_x.en_prueba_item is null then raise exception 'PRUEBA ALT7c2 · d: la 9302 no debía encenderse.'; end if;
  if (select causa from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9302')) <> 'cuadre_recibida' then
    raise exception 'PRUEBA ALT7c2 · d: la causa de la 9302 debía ser cuadre_recibida y es %.', (select causa from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9302')); end if;
  -- e · la 9304 (3 libros): no se enciende; la 9303 (2 noches no_se_pudo) espera sin causa; f · la 9305 sin documentos: «nada que cuadrar».
  select s.encendida into v_x from public.conta_erp10_salida_empresa s where s.company_id = (select v::uuid from _t where k = 'c9304');
  if v_x.encendida then raise exception 'PRUEBA ALT7c2 · e: la 9304 cuadró con 3 libros y no debía encenderse.'; end if;
  if (select estado from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9303')) <> 'en_prueba' or
     (select causa_texto from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9303')) is not null then
    raise exception 'PRUEBA ALT7c2 · e: la 9303 con 2 noches caídas debía esperar sin texto.'; end if;
  if (select causa_texto from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9305')) !~ 'No hay nada que cuadrar' then
    raise exception 'PRUEBA ALT7c2 · f: la 9305 sin documentos debía decir «No hay nada que cuadrar».'; end if;
end $$;

-- h · el freno por cuadre_*: lote de 5, dos causas distintas con 1 cada una → el 10 % manda (0,5): frenado, con aviso crítico, una vez.
do $$ declare v_b record; begin
  select estado, frenado_causa, frenado_n into v_b from public.conta_alta_bloque where id = (select v::uuid from _t where k = 'lote');
  if v_b.estado <> 'frenado' or v_b.frenado_causa !~ '^cuadre_' then raise exception 'PRUEBA ALT7c2 · h: el lote debía frenarse por cuadre_*: %', v_b; end if;
  if (select count(*) from public.system_alert_queue where debounce_kind like 'alta_bloque-freno-' || (select v from _t where k = 'lote') || '%') <> 1 then
    raise exception 'PRUEBA ALT7c2 · h: debía salir UN aviso crítico del freno.'; end if;
end $$;

-- i · el correo: uno por lote y noche, solo recuentos; la segunda llamada del mismo día no lo repite.
do $$ declare v_n integer; v_m text; begin
  select count(*), min(message) into v_n, v_m from public.system_alert_queue where debounce_kind = 'alta_bloque_noche-' || (select v from _t where k = 'lote') || '-2026-12-22';
  if v_n <> 1 then raise exception 'PRUEBA ALT7c2 · i: debía salir UN correo del lote (hay %).', v_n; end if;
  if v_m ~ 'PRUEBA ALT7c2|X00' then raise exception 'PRUEBA ALT7c2 · i: el correo lleva nombres o NIF.'; end if;
  raise notice 'correo: %', v_m;
  perform public.conta_alta_bloque_revisar_cuadre('2026-12-22 06:20:00+00');
  select count(*) into v_n from public.system_alert_queue where debounce_kind = 'alta_bloque_noche-' || (select v from _t where k = 'lote') || '-2026-12-22';
  if v_n <> 1 then raise exception 'PRUEBA ALT7c2 · i: la segunda llamada repitió el correo.'; end if;
end $$;

-- e · segunda revisión (24/12): la 9303 con 3 noches caídas lo dice; g · la 9305 encendida a mano en Ajustes pasa a en_salida tal cual.
insert into public.conta_erp10_cuadre (account_id, company_id, noche, origen, niveles, libros, estado, motivo, empezado_en)
  select 'd5ac0000-0000-4000-8000-0000000000a0', v::uuid, '2026-12-23', 'noche', '{}', '{}', 'no_se_pudo', 'ERP10 tardó', '2026-12-23 03:10:00+01' from _t where k = 'c9303';
-- Como el botón de Ajustes: enciende y NO borra la marca de prueba.
update public.conta_erp10_salida_empresa set encendida = true, cambiado_por_nombre = 'Ana de Ajustes' where company_id = (select v::uuid from _t where k = 'c9305');
do $$ begin
  perform public.conta_alta_bloque_revisar_cuadre('2026-12-24 06:10:00+00');
  if (select causa_texto from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9303')) !~ '3 noches' then
    raise exception 'PRUEBA ALT7c2 · e: la 9303 debía decir «no se ha podido cuadrar en 3 noches».'; end if;
  if (select estado from public.conta_alta_bloque_item where id = (select v::uuid from _t where k = 'i9305')) <> 'en_salida' then
    raise exception 'PRUEBA ALT7c2 · g: la 9305 encendida a mano debía pasar a en_salida.'; end if;
  if (select cambiado_por_nombre from public.conta_erp10_salida_empresa where company_id = (select v::uuid from _t where k = 'c9305')) <> 'Ana de Ajustes'
     or (select en_prueba_item from public.conta_erp10_salida_empresa where company_id = (select v::uuid from _t where k = 'c9305')) is not null then
    raise exception 'PRUEBA ALT7c2 · g: debía conservar quién la encendió y borrar la marca.'; end if;
end $$;

-- Los cron: si hay pg_cron, los dos existen y a las horas dichas (sin lote no hacen nada).
do $$ begin
  if to_regclass('cron.job') is not null then
    if not exists (select 1 from cron.job where jobname = 'conta-alta-bloque-despertar' and schedule = '*/3 22,23,0,1 * * *')
       or not exists (select 1 from cron.job where jobname = 'conta-alta-bloque-revisar-cuadre' and schedule = '10 5,6 * * *') then
      raise exception 'PRUEBA ALT7c2 · cron: faltan los dos cron o no tienen la hora dicha.'; end if;
  end if;
end $$;

-- Vuelta atrás.
\i supabase/vuelta-atras/20261219T2100_c2x7q4_alt7c2_alta_en_bloque_noche.down.sql
do $$ begin
  if to_regprocedure('public.conta_alta_bloque_despertar()') is not null or to_regprocedure('public.conta_alta_bloque_revisar_cuadre(timestamptz)') is not null then
    raise exception 'PRUEBA ALT7c2 · vuelta atrás: no quitó las dos funciones.'; end if;
end $$;
\echo 'PRUEBA ALT7c2: todo bien (se deshace).'
rollback;
