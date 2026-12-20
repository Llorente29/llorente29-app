-- supabase/staging/sql/20261219_alt7a_alta_en_bloque_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de ALT7a (20261219T1850_pehk3v_alt7a_alta_en_bloque). Todo en una transacción con ROLLBACK:
-- nada queda. Con la asesoría de la semilla P01 (…a0; su administradora …a1 y su encargada …a2) y códigos y datos INVENTADOS (T11).
-- Nombra lo añadido: public.conta_alta_bloque_crear/_anular/_seguir/_reservar/_apuntar/_encender y la columna conta_erp10_salida_empresa.en_prueba_item.
--
--   a · crear: un no administrador da 42501; los que ya no pasan (módulos, leído hace 41 días, ya en Sumied, repetido, sin modalidad) paran
--       el lote ENTERO y se nombran; el lote bueno guarda el OK (quién, cuándo, frase) y ordena de menos a más movimientos; solo un lote abierto;
--       más de 30, error
--   b · reservar: fuera de la ventana (02:45) nada; uno a la vez; la reserva cortada cuenta como intento y a la tercera es fallo «cortada»;
--       «cambió desde el OK» salta sin contar para el freno; solo service_role
--   c · apuntar: los cuatro pasos → en_prueba y noche de cuadre (antes y después de las 03:00); pasajero 3 veces; fijo a la primera; causa fuera del catálogo
--   d · freno: lote de 5 → al primer fallo; lote de 30 → al cuarto (no al tercero); una causa de lote → al primero; los saltados no cuentan;
--       seguir pide administrador y OK nuevo y el freno vuelve a contar desde cero; anular
--   e · encender: sin cuadre, con diferencias o sin los cuatro libros no; con «cuadra» sí, y quita la marca de prueba; sin documentos de ERP10 no exige cuadre
--   f · las columnas de autoría que usará ALT7b admiten nulos (la consulta a information_schema, pegada) y los permisos de las funciones

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ALT7a: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA ALT7a: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;

-- El semáforo (SEM1a) todavía no está en la estructura de staging: se pone aquí, dentro de la transacción.
do $$ begin if to_regclass('public.conta_semaforo_autonomo') is null then perform 1; end if; end $$;
\i supabase/migrations/20261219T1200_nawpxz_sem1a_semaforo_autonomos.sql
\i supabase/migrations/20261219T1850_pehk3v_alt7a_alta_en_bloque.sql
set local statement_timeout = '120s';

create temp table _t (k text primary key, v text);
grant all on _t to public;

-- Datos inventados: 40 códigos en el semáforo del despacho (9101…9140), todos «verdes» (directa, sin error, leídos hoy).
insert into public.conta_semaforo_autonomo (account_id, codigo, nombre, nif, tipo_contabilidad, lectura, leido_en)
select 'd5ac0000-0000-4000-8000-0000000000a0', g::text, 'PRUEBA ALT7 ' || g, 'X00' || g || 'Z', 1,
       jsonb_build_object('actividad', jsonb_build_object('ejercicio', 2026, 'tramo', 2, 'movimientos', (g - 9100) * 10)), now() - interval '1 day'
  from generate_series(9101, 9140) g;
-- Casos malos: 9103 módulos, 9104 leído hace 41 días, 9106 con error.
update public.conta_semaforo_autonomo set tipo_contabilidad = 2 where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and codigo = '9103';
update public.conta_semaforo_autonomo set leido_en = now() - interval '41 days' where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and codigo = '9104';
update public.conta_semaforo_autonomo set error = 'ERP10 tardó' where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and codigo = '9106';

-- a ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- La encargada (no administradora): 42501.
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a2","role":"authenticated"}';
do $$ declare v_msg text; begin
  begin
    perform public.conta_alta_bloque_crear('d5ac0000-0000-4000-8000-0000000000a0', '[{"codigo":"9101","regimen":"simplificada"}]', 'x');
    raise exception 'PRUEBA ALT7a · a: la encargada no debía poder.';
  exception when sqlstate '42501' then null; end;
end $$;

-- La administradora: los que ya no pasan paran el lote entero, y se nombran.
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare v_msg text; v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; begin
  begin
    perform public.conta_alta_bloque_crear(v_d, '[{"codigo":"9101","regimen":"simplificada"},{"codigo":"9103","regimen":"simplificada"},
      {"codigo":"9104","regimen":"normal"},{"codigo":"9106","regimen":"normal"},{"codigo":"9101","regimen":"normal"},{"codigo":"9107"},{"codigo":"9999","regimen":"normal"}]', 'frase');
    raise exception 'PRUEBA ALT7a · a: no debía crear con malos.';
  exception when sqlstate '22023' then
    get stacked diagnostics v_msg = message_text;
    raise notice 'a · el mensaje: %', v_msg;
    if v_msg !~ '9103' or v_msg !~ '9104' or v_msg !~ '9106' or v_msg !~ 'repetido' or v_msg !~ '9107' or v_msg !~ '9999' then
      raise exception 'PRUEBA ALT7a · a: el mensaje no nombra todos los malos: %', v_msg; end if;
  end;
  if exists (select 1 from public.conta_alta_bloque where account_id = v_d) then raise exception 'PRUEBA ALT7a · a: se creó algo con malos.'; end if;
  -- Ya en Sumied (la salida de una empresa del despacho con ese código): no pasa.
  if exists (select 1 from public.company c where c.account_id = v_d) then
    insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde)
      select c.id, c.account_id, false, '9108', 8, '2026-01-01' from public.company c where c.account_id = v_d
       and not exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = c.id) limit 1;
    if found then
      begin perform public.conta_alta_bloque_crear(v_d, '[{"codigo":"9108","regimen":"normal"}]', 'x'); raise exception 'PRUEBA ALT7a · a: dio de alta uno que ya está en Sumied.';
      exception when sqlstate '22023' then
        get stacked diagnostics v_msg = message_text;
        if v_msg !~ 'ya está en Sumied' then raise exception 'PRUEBA ALT7a · a: mensaje %', v_msg; end if;
      end;
      delete from public.conta_erp10_salida_empresa where codigo_erp10 = '9108';
    else raise notice 'a · (sin empresa libre del despacho: no se prueba «ya en Sumied»)'; end if;
  end if;
end $$;
-- Más de 30.
do $$ declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_items jsonb; begin
  select jsonb_agg(jsonb_build_object('codigo', g::text, 'regimen', 'simplificada')) into v_items from generate_series(9101, 9131) g;
  begin perform public.conta_alta_bloque_crear(v_d, v_items, 'x'); raise exception 'PRUEBA ALT7a · a: más de 30 pasó.';
  exception when sqlstate '22023' then null; end;
end $$;

-- El lote bueno: 9101 (10 mov.), 9102 (20), 9105 (50) → se pide en otro orden; entra de menos a más movimientos.
do $$ declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_x jsonb; v_l uuid; v_o text; begin
  v_x := public.conta_alta_bloque_crear(v_d, '[{"codigo":"9105","regimen":"normal"},{"codigo":"9101","regimen":"simplificada"},{"codigo":"9102","regimen":"simplificada"}]',
    'Dar de alta 3: 9101, 9102, 9105');
  v_l := (v_x ->> 'lote_id')::uuid;
  raise notice 'a · %', v_x ->> 'texto';
  if v_x ->> 'texto' !~ 'Lote preparado: 3 autónomos' or v_x ->> 'texto' !~ 'Laura Ortega' then raise exception 'PRUEBA ALT7a · a: texto % ', v_x; end if;
  select string_agg(codigo, ',' order by orden) into v_o from public.conta_alta_bloque_item where lote_id = v_l;
  if v_o <> '9101,9102,9105' then raise exception 'PRUEBA ALT7a · a: el orden es %', v_o; end if;
  if not exists (select 1 from public.conta_alta_bloque where id = v_l and estado = 'esperando' and n_items = 3 and ok_por = 'd5ac0000-0000-4000-8000-0000000000a1'
                   and ok_por_nombre = 'Laura Ortega' and ok_texto = 'Dar de alta 3: 9101, 9102, 9105')
     or (select count(*) from public.conta_alta_bloque_ok where lote_id = v_l and que = 'lanzar' and por_nombre = 'Laura Ortega') <> 1 then
    raise exception 'PRUEBA ALT7a · a: el OK no se guardó con quién y la frase.'; end if;
  if (select regimen from public.conta_alta_bloque_item where lote_id = v_l and codigo = '9105') <> 'normal' or
     (select movimientos from public.conta_alta_bloque_item where lote_id = v_l and codigo = '9105') <> 50 then raise exception 'PRUEBA ALT7a · a: régimen o foto mal'; end if;
  insert into _t values ('lote1', v_l::text);
  -- Un solo lote abierto.
  begin perform public.conta_alta_bloque_crear(v_d, '[{"codigo":"9108","regimen":"simplificada"}]', 'otro'); raise exception 'PRUEBA ALT7a · a: dos lotes abiertos.';
  exception when sqlstate '55006' then null; end;
end $$;

-- b ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Solo service_role reserva y apunta.
do $$ begin
  begin perform public.conta_alta_bloque_reservar(); raise exception 'PRUEBA ALT7a · b: una persona reservó.'; exception when sqlstate '42501' then null; end;
end $$;
set local request.jwt.claims = '{"role":"service_role"}';
do $$ declare v_x jsonb; v_l uuid := (select v::uuid from _t where k = 'lote1'); v_it uuid; v_i public.conta_alta_bloque_item; begin
  -- Fuera de la ventana: las 02:45 de Madrid (01:45 UTC en diciembre) ya no; las 12:00 tampoco.
  if public.conta_alta_bloque_reservar('2026-12-20 01:45:00+00') is not null then raise exception 'PRUEBA ALT7a · b: reservó a las 02:45.'; end if;
  if public.conta_alta_bloque_reservar('2026-12-20 11:00:00+00') is not null then raise exception 'PRUEBA ALT7a · b: reservó a mediodía.'; end if;
  -- Dentro: 00:30 de Madrid. Da el primero (9101), y a la vez, ninguno más.
  v_x := public.conta_alta_bloque_reservar('2026-12-19 23:30:00+00');
  if v_x ->> 'codigo' <> '9101' or v_x ->> 'regimen' <> 'simplificada' or v_x ->> 'ok_por_nombre' <> 'Laura Ortega' then raise exception 'PRUEBA ALT7a · b: dio %', v_x; end if;
  if public.conta_alta_bloque_reservar('2026-12-19 23:31:00+00') is not null then raise exception 'PRUEBA ALT7a · b: dos a la vez.'; end if;
  if (select estado from public.conta_alta_bloque where id = v_l) <> 'en_marcha' then raise exception 'PRUEBA ALT7a · b: el lote no está en marcha.'; end if;
  -- La reserva cortada (6 minutos): un intento, espera 10 minutos; se da el siguiente (9102), no el cortado.
  v_x := public.conta_alta_bloque_reservar('2026-12-19 23:37:00+00');
  if v_x ->> 'codigo' <> '9102' then raise exception 'PRUEBA ALT7a · b: tras el corte dio %', v_x; end if;
  select * into v_i from public.conta_alta_bloque_item where lote_id = v_l and codigo = '9101';
  if v_i.estado <> 'pendiente' or v_i.intentos <> 1 or v_i.siguiente_intento <> '2026-12-19 23:47:00+00' then raise exception 'PRUEBA ALT7a · b: el cortado quedó %', v_i; end if;
  -- Cortado otras dos veces → fallo «cortada».
  update public.conta_alta_bloque_item set estado = 'en_curso', reservado_desde = '2026-12-19 23:00:00+00', intentos = 2 where id = v_i.id;
  perform public.conta_alta_bloque_reservar('2026-12-19 23:50:00+00');
  select * into v_i from public.conta_alta_bloque_item where id = v_i.id;
  if v_i.estado <> 'fallo' or v_i.causa <> 'cortada' or v_i.intentos <> 3 then raise exception 'PRUEBA ALT7a · b: a la tercera no es fallo cortada: %', v_i; end if;
end $$;

-- c ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$ declare
  v_l uuid := (select v::uuid from _t where k = 'lote1'); v_i uuid; v_r jsonb; v_c uuid;
  v_ok constant jsonb := '{"alta":{"ok":true,"n":1},"recibidas":{"ok":true,"n":10},"ingresos":{"ok":true,"n":5},"bienes":{"ok":true,"n":0}}';
begin
  select id into v_c from public.company order by id limit 1;
  insert into _t values ('empresa1', v_c::text);
  select id into v_i from public.conta_alta_bloque_item where lote_id = v_l and codigo = '9102';  -- en_curso desde la reserva de 23:37 y cortado por la de 23:50: vuelve a pendiente
  if (select estado from public.conta_alta_bloque_item where id = v_i) <> 'en_curso' and (select estado from public.conta_alta_bloque_item where id = v_i) <> 'pendiente' then
    raise exception 'PRUEBA ALT7a · c: estado raro de 9102'; end if;
  update public.conta_alta_bloque_item set estado = 'en_curso', reservado_desde = now(), intentos = 0 where id = v_i;
  -- Una vuelta con la mitad de los pasos: vuelve a pendiente sin causa.
  v_r := public.conta_alta_bloque_apuntar(v_i, jsonb_build_object('company_id', v_c, 'pasos', '{"alta":{"ok":true,"n":1}}'::jsonb));
  if v_r ->> 'estado' <> 'pendiente' then raise exception 'PRUEBA ALT7a · c: media vuelta: %', v_r; end if;
  if (select company_id from public.conta_alta_bloque_item where id = v_i) <> v_c or (select alta_en from public.conta_alta_bloque_item where id = v_i) is null then
    raise exception 'PRUEBA ALT7a · c: no guardó la empresa ni el alta'; end if;
  -- Los cuatro pasos a las 00:36 de Madrid → en_prueba y cuadre esta misma noche (20/12); a las 03:10 → la siguiente (21/12).
  update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_i;
  v_r := public.conta_alta_bloque_apuntar(v_i, jsonb_build_object('pasos', v_ok), '2026-12-19 23:36:00+00');
  if v_r ->> 'estado' <> 'en_prueba' or (select noche_cuadre from public.conta_alta_bloque_item where id = v_i) <> '2026-12-20' then raise exception 'PRUEBA ALT7a · c: %', v_r; end if;
  update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_i;
  perform public.conta_alta_bloque_apuntar(v_i, jsonb_build_object('pasos', v_ok), '2026-12-20 02:10:00+00');
  if (select noche_cuadre from public.conta_alta_bloque_item where id = v_i) <> '2026-12-21' then raise exception 'PRUEBA ALT7a · c: después de las 03:00 debía ser el 21/12'; end if;
  -- Pasajero: 3 veces (pendiente, pendiente, fallo). Fijo: a la primera.
  update public.conta_alta_bloque_item set estado = 'en_curso', intentos = 0, pasos = '{}', causa = null where id = v_i;
  v_r := public.conta_alta_bloque_apuntar(v_i, '{"fallo":{"causa":"erp10_tarde","texto":"ERP10 tardó más de 90 s","pasajero":true}}', '2026-12-19 23:40:00+00');
  if v_r ->> 'estado' <> 'pendiente' or (select intentos from public.conta_alta_bloque_item where id = v_i) <> 1
     or (select siguiente_intento from public.conta_alta_bloque_item where id = v_i) <> '2026-12-19 23:50:00+00' then raise exception 'PRUEBA ALT7a · c: pasajero 1: %', v_r; end if;
  update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_i;
  v_r := public.conta_alta_bloque_apuntar(v_i, '{"fallo":{"causa":"erp10_tarde","texto":"x","pasajero":true}}');
  if v_r ->> 'estado' <> 'pendiente' then raise exception 'PRUEBA ALT7a · c: pasajero 2: %', v_r; end if;
  update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_i;
  v_r := public.conta_alta_bloque_apuntar(v_i, '{"fallo":{"causa":"erp10_tarde","texto":"x","pasajero":true}}');
  if v_r ->> 'estado' <> 'fallo' or (select intentos from public.conta_alta_bloque_item where id = v_i) <> 3 then raise exception 'PRUEBA ALT7a · c: pasajero 3: %', v_r; end if;
  -- Una causa fuera del catálogo (o el texto del error) no entra; un ítem que no está en curso, tampoco.
  update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_i;
  begin perform public.conta_alta_bloque_apuntar(v_i, '{"fallo":{"causa":"ERP10 contesta 500 para Pepito"}}'); raise exception 'PRUEBA ALT7a · c: causa libre';
  exception when sqlstate '22023' then null; end;
  begin perform public.conta_alta_bloque_apuntar(v_i, '{"saltado":{"causa":"erp10_tarde"}}'); raise exception 'PRUEBA ALT7a · c: saltado con causa de fallo';
  exception when sqlstate '22023' then null; end;
  update public.conta_alta_bloque_item set estado = 'pendiente' where id = v_i;
  begin perform public.conta_alta_bloque_apuntar(v_i, '{}'); raise exception 'PRUEBA ALT7a · c: apuntó un pendiente';
  exception when sqlstate '55006' then null; end;
end $$;

-- «Cambió desde el OK»: 9105 se vuelve a leer antes de reservarlo → saltado, sin contar.
do $$ declare v_l uuid := (select v::uuid from _t where k = 'lote1'); v_x jsonb; begin
  -- El lote de 3 se frenó solo con el fallo «cortada» (10 % de 3 = 0,3): es lo pedido. La administradora sigue con un OK nuevo.
  if (select estado from public.conta_alta_bloque where id = v_l) <> 'frenado' then raise exception 'PRUEBA ALT7a · b: el fallo «cortada» debía frenar el lote de 3.'; end if;
  set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
  perform public.conta_alta_bloque_seguir(v_l);
  set local request.jwt.claims = '{"role":"service_role"}';
  update public.conta_semaforo_autonomo set leido_en = now() where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and codigo = '9105';
  update public.conta_alta_bloque_item set estado = 'fallo', causa = 'erp10_no_existe', causa_texto = 'x' where lote_id = v_l and codigo = '9102';
  update public.conta_alta_bloque_item set estado = 'pendiente', reservado_desde = null, siguiente_intento = null, intentos = 0 where lote_id = v_l and codigo = '9105';
  v_x := public.conta_alta_bloque_reservar('2026-12-20 00:20:00+00');
  if v_x is not null then raise exception 'PRUEBA ALT7a · b: reservó un cambiado: %', v_x; end if;
  if not exists (select 1 from public.conta_alta_bloque_item where lote_id = v_l and codigo = '9105' and estado = 'saltado' and causa = 'cambio_desde_ok') then
    raise exception 'PRUEBA ALT7a · b: no quedó saltado por cambio: %', (select jsonb_agg(jsonb_build_object('c', codigo, 'e', estado, 'si', siguiente_intento, 'r', reservado_desde, 'lote', (select estado from public.conta_alta_bloque where id = lote_id))) from public.conta_alta_bloque_item where lote_id = v_l); end if;
  -- Ya no queda nada pendiente: el lote está acabado (con sus fallos a la vista, no oculto).
  if (select estado from public.conta_alta_bloque where id = v_l) not in ('acabado', 'frenado') then raise exception 'PRUEBA ALT7a · b: el lote no acabó: %', (select estado from public.conta_alta_bloque where id = v_l); end if;
end $$;

-- d ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Un lote nuevo exige cerrar el anterior; si está acabado, no estorba. Si estuviera frenado, se anula.
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare v_l uuid := (select v::uuid from _t where k = 'lote1'); begin
  if (select estado from public.conta_alta_bloque where id = v_l) = 'frenado' then perform public.conta_alta_bloque_anular(v_l); end if;
  -- Anular uno acabado no se puede.
  if (select estado from public.conta_alta_bloque where id = v_l) = 'acabado' then
    begin perform public.conta_alta_bloque_anular(v_l); raise exception 'PRUEBA ALT7a · d: anuló un lote acabado.'; exception when sqlstate '55006' then null; end;
  end if;
end $$;

-- d1 · Lote de 5: el primer fallo definitivo frena (10 % de 5 = 0,5).
do $$ declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_x jsonb; v_l uuid; v_it uuid; v_r jsonb; begin
  v_x := public.conta_alta_bloque_crear(v_d, '[{"codigo":"9111","regimen":"simplificada"},{"codigo":"9112","regimen":"simplificada"},{"codigo":"9113","regimen":"simplificada"},
    {"codigo":"9114","regimen":"simplificada"},{"codigo":"9115","regimen":"simplificada"}]', 'lote de 5');
  v_l := (v_x ->> 'lote_id')::uuid;
  select id into v_it from public.conta_alta_bloque_item where lote_id = v_l order by orden limit 1;
  update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_it;
  set local request.jwt.claims = '{"role":"service_role"}';
  v_r := public.conta_alta_bloque_apuntar(v_it, '{"fallo":{"causa":"erp10_no_existe","texto":"El código no existe en ERP10"}}');
  if (v_r ->> 'frenado')::boolean is not true or (select estado from public.conta_alta_bloque where id = v_l) <> 'frenado'
     or (select frenado_causa from public.conta_alta_bloque where id = v_l) <> 'erp10_no_existe' then raise exception 'PRUEBA ALT7a · d: lote de 5 no frenó al primero: %', v_r; end if;
  -- Frenado: no se reserva nada.
  if public.conta_alta_bloque_reservar('2026-12-20 00:30:00+00') is not null then raise exception 'PRUEBA ALT7a · d: reservó con el lote frenado.'; end if;
  -- Seguir: la encargada no puede; un lote que no está frenado, tampoco; la administradora sí, con OK nuevo, y el freno vuelve a contar desde cero.
  set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a2","role":"authenticated"}';
  begin perform public.conta_alta_bloque_seguir(v_l); raise exception 'PRUEBA ALT7a · d: la encargada siguió.'; exception when sqlstate '42501' then null; end;
  set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
  perform public.conta_alta_bloque_seguir(v_l);
  if (select estado from public.conta_alta_bloque where id = v_l) <> 'en_marcha' or (select count(*) from public.conta_alta_bloque_ok where lote_id = v_l) <> 2
     or (select cuenta_freno from public.conta_alta_bloque_item where id = v_it) then raise exception 'PRUEBA ALT7a · d: seguir mal.'; end if;
  begin perform public.conta_alta_bloque_seguir(v_l); raise exception 'PRUEBA ALT7a · d: seguir uno no frenado.'; exception when sqlstate '55006' then null; end;
  -- Los saltados no cuentan: cuatro «ya_en_sumied» no frenan.
  set local request.jwt.claims = '{"role":"service_role"}';
  for v_it in select id from public.conta_alta_bloque_item where lote_id = v_l and estado = 'pendiente' loop
    update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_it;
    v_r := public.conta_alta_bloque_apuntar(v_it, '{"saltado":{"causa":"ya_en_sumied","texto":"Ya está en Sumied"}}');
    if (v_r ->> 'frenado')::boolean then raise exception 'PRUEBA ALT7a · d: un saltado frenó.'; end if;
  end loop;
  if (select estado from public.conta_alta_bloque where id = v_l) <> 'acabado' then raise exception 'PRUEBA ALT7a · d: el lote de 5 no acabó: %', (select estado from public.conta_alta_bloque where id = v_l); end if;
end $$;

-- d2 · Lote de 30: el cuarto fallo de la misma causa frena (no el tercero). Otra causa no se suma.
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_items jsonb; v_x jsonb; v_l uuid; v_it uuid; v_r jsonb; n int := 0; begin
  select jsonb_agg(jsonb_build_object('codigo', g::text, 'regimen', 'simplificada')) into v_items from generate_series(9101, 9140) g where g not in (9103, 9104, 9106, 9105, 9111, 9112, 9113, 9114, 9115);
  select jsonb_agg(e) into v_items from (select e from jsonb_array_elements(v_items) e limit 30) s;
  v_x := public.conta_alta_bloque_crear(v_d, v_items, 'lote de 30');
  v_l := (v_x ->> 'lote_id')::uuid;
  if (v_x ->> 'n')::int <> 30 then raise exception 'PRUEBA ALT7a · d: no eran 30: %', v_x; end if;
  set local request.jwt.claims = '{"role":"service_role"}';
  for v_it in select id from public.conta_alta_bloque_item where lote_id = v_l order by orden limit 4 loop
    n := n + 1;
    update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_it;
    v_r := public.conta_alta_bloque_apuntar(v_it, (case when n = 3 then '{"fallo":{"causa":"erp10_5xx","texto":"ERP10 contestó 500"}}'
                                                       else '{"fallo":{"causa":"erp10_no_existe","texto":"El código no existe"}}' end)::jsonb);
    if n < 4 and (v_r ->> 'frenado')::boolean then raise exception 'PRUEBA ALT7a · d: frenó en el fallo % de un lote de 30: %', n, v_r; end if;
  end loop;
  -- 3 de una causa y 1 de otra: no frena. Un cuarto de la primera, sí.
  if (select estado from public.conta_alta_bloque where id = v_l) = 'frenado' then raise exception 'PRUEBA ALT7a · d: frenó con 3+1 de causas distintas.'; end if;
  select id into v_it from public.conta_alta_bloque_item where lote_id = v_l and estado = 'pendiente' order by orden limit 1;
  update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_it;
  v_r := public.conta_alta_bloque_apuntar(v_it, '{"fallo":{"causa":"erp10_no_existe","texto":"El código no existe"}}');
  if (v_r ->> 'frenado')::boolean is not true then raise exception 'PRUEBA ALT7a · d: el 4.º de la misma causa no frenó.'; end if;
end $$;
-- Anula lo que falta (dos pasos de OK: el de anular queda guardado).
set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
do $$ declare v_l uuid; v_r jsonb; begin
  select id into v_l from public.conta_alta_bloque where account_id = 'd5ac0000-0000-4000-8000-0000000000a0' and estado = 'frenado';
  v_r := public.conta_alta_bloque_anular(v_l);
  if (v_r ->> 'anulados')::int <> 25 or (select estado from public.conta_alta_bloque where id = v_l) <> 'anulado'
     or not exists (select 1 from public.conta_alta_bloque_ok where lote_id = v_l and que = 'anular' and por_nombre = 'Laura Ortega') then raise exception 'PRUEBA ALT7a · d: anular: %', v_r; end if;
end $$;

-- d3 · Una causa de lote (claves de ERP10) frena a la primera, aunque el lote sea de 30.
do $$ declare v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_x jsonb; v_l uuid; v_it uuid; v_r jsonb; begin
  v_x := public.conta_alta_bloque_crear(v_d, (select jsonb_agg(jsonb_build_object('codigo', g::text, 'regimen', 'normal')) from generate_series(9121, 9140) g), 'lote de 20');
  v_l := (v_x ->> 'lote_id')::uuid;
  select id into v_it from public.conta_alta_bloque_item where lote_id = v_l order by orden limit 1;
  update public.conta_alta_bloque_item set estado = 'en_curso' where id = v_it;
  set local request.jwt.claims = '{"role":"service_role"}';
  v_r := public.conta_alta_bloque_apuntar(v_it, '{"fallo":{"causa":"erp10_claves","texto":"ERP10 no acepta las claves"}}');
  if (v_r ->> 'frenado')::boolean is not true or (select frenado_causa from public.conta_alta_bloque where id = v_l) <> 'erp10_claves' then raise exception 'PRUEBA ALT7a · d: erp10_claves no frenó a la primera: %', v_r; end if;
  set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
  perform public.conta_alta_bloque_anular(v_l);
end $$;

-- e ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Una empresa en prueba: salida apagada con la marca del ítem, ítem en_prueba con su alta.
do $$ declare
  v_d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; v_c uuid := (select v::uuid from _t where k = 'empresa1'); v_l uuid; v_it uuid; v_x jsonb; v_cu uuid; v_ac uuid;
begin
  select account_id into v_ac from public.company where id = v_c;
  v_x := public.conta_alta_bloque_crear(v_d, '[{"codigo":"9131","regimen":"simplificada"}]', 'uno para encender');
  v_l := (v_x ->> 'lote_id')::uuid;
  select id into v_it from public.conta_alta_bloque_item where lote_id = v_l;
  delete from public.conta_erp10_cuadre where company_id = v_c;
  delete from public.conta_estimacion_erp10 where company_id = v_c;
  delete from public.conta_erp10_salida_empresa where company_id = v_c;
  insert into public.conta_erp10_salida_empresa (company_id, account_id, encendida, codigo_erp10, largo_subcuenta, desde, en_prueba_item)
    values (v_c, v_ac, false, '9131', 8, '2026-01-01', v_it);
  update public.conta_alta_bloque_item set estado = 'en_prueba', company_id = v_c, alta_en = now() - interval '2 hours' where id = v_it;
  -- Con documentos traídos de ERP10, hay que cuadrar.
  insert into public.conta_estimacion_erp10 (account_id, company_id, tipo, ejercicio, actividad, numero, documento_id, como) values (v_ac, v_c, 'emitida', 2026, 1, 1, gen_random_uuid(), 'nueva');
  begin perform public.conta_alta_bloque_encender(v_it); raise exception 'PRUEBA ALT7a · e: encendió sin cuadre.'; exception when sqlstate '55006' then null; end;
  -- Un cuadre con diferencias: no.
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, estado, libros, niveles, diferencias) values (v_ac, v_c, current_date - 1, 'no_cuadra', array['emitida','recibida','otro_ingreso','otro_gasto'], array[1]::smallint[], 3);
  begin perform public.conta_alta_bloque_encender(v_it); raise exception 'PRUEBA ALT7a · e: encendió con diferencias.'; exception when sqlstate '55006' then null; end;
  -- Cuadra pero sin los cuatro libros: no.
  update public.conta_erp10_cuadre set estado = 'cuadra', diferencias = 0, libros = array['emitida','recibida'] where company_id = v_c;
  begin perform public.conta_alta_bloque_encender(v_it); raise exception 'PRUEBA ALT7a · e: encendió sin los cuatro libros.'; exception when sqlstate '55006' then null; end;
  -- La encargada (no administradora): no.
  update public.conta_erp10_cuadre set libros = array['emitida','recibida','otro_ingreso','otro_gasto'] where company_id = v_c;
  set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a2","role":"authenticated"}';
  begin perform public.conta_alta_bloque_encender(v_it); raise exception 'PRUEBA ALT7a · e: la encargada encendió.'; exception when sqlstate '42501' then null; end;
  -- Limpio: sí.
  set local request.jwt.claims = '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}';
  v_x := public.conta_alta_bloque_encender(v_it);
  raise notice 'e · %', v_x ->> 'texto';
  if not exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_c and encendida and en_prueba_item is null and libro_sola is not true and cambiado_por_nombre = 'Laura Ortega')
     or not exists (select 1 from public.conta_alta_bloque_item where id = v_it and estado = 'en_salida' and en_salida_por = 'd5ac0000-0000-4000-8000-0000000000a1' and cuadre_estado = 'cuadra' and cuadre_diferencias = 0) then
    raise exception 'PRUEBA ALT7a · e: no quedó encendida como debía.'; end if;
  begin perform public.conta_alta_bloque_encender(v_it); raise exception 'PRUEBA ALT7a · e: encendió dos veces.'; exception when sqlstate '55006' then null; end;
  -- Sin documentos de ERP10: no hay nada que cuadrar y no se exige (otra empresa en prueba).
  update public.conta_alta_bloque_item set estado = 'en_prueba' where id = v_it;
  update public.conta_erp10_salida_empresa set encendida = false, en_prueba_item = v_it where company_id = v_c;
  delete from public.conta_erp10_cuadre where company_id = v_c;
  delete from public.conta_estimacion_erp10 where company_id = v_c;
  perform public.conta_alta_bloque_encender(v_it);
  if not exists (select 1 from public.conta_erp10_salida_empresa where company_id = v_c and encendida and en_prueba_item is null) then raise exception 'PRUEBA ALT7a · e: sin documentos no encendió.'; end if;
  perform public.conta_alta_bloque_anular(v_l);
exception when sqlstate '55006' then
  -- el lote ya estaba acabado: no se puede anular, y no importa.
  null;
end $$;

-- f ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Las columnas de autoría que usarán las funciones de traer en ALT7b (con service_role, auth.uid() es nulo): ¿admiten nulos? (regla 40, pegada)
\echo 'f · columnas de autoría que apuntan quién trajo (nulables?):'
select table_name, column_name, is_nullable from information_schema.columns
 where table_schema = 'public' and table_name in ('conta_estimacion_erp10', 'conta_estimacion_factura_recibida', 'conta_estimacion_factura_emitida', 'conta_estimacion_otro_gasto', 'conta_estimacion_otro_ingreso', 'conta_estimacion_bien')
   and (column_name ~ '(creado|traida|importad|alta|apunt).*(por|user)' or column_name in ('created_by', 'creado_por', 'traida_por', 'importado_por'))
 order by 1, 2;
do $$ begin
  if has_function_privilege('authenticated', 'public.conta_alta_bloque_reservar(timestamptz)', 'execute') or has_function_privilege('authenticated', 'public.conta_alta_bloque_apuntar(uuid,jsonb,timestamptz)', 'execute')
     or has_function_privilege('anon', 'public.conta_alta_bloque_crear(uuid,jsonb,text)', 'execute') or not has_function_privilege('service_role', 'public.conta_alta_bloque_reservar(timestamptz)', 'execute')
     or not has_function_privilege('authenticated', 'public.conta_alta_bloque_crear(uuid,jsonb,text)', 'execute') then
    raise exception 'PRUEBA ALT7a · f: permisos mal.'; end if;
  -- La vuelta atrás deja la base sin nada de ALT7a.
end $$;
\i supabase/vuelta-atras/20261219T1850_pehk3v_alt7a_alta_en_bloque.down.sql
do $$ begin
  if to_regclass('public.conta_alta_bloque') is not null or to_regprocedure('public.conta_alta_bloque_crear(uuid,jsonb,text)') is not null
     or exists (select 1 from information_schema.columns where table_name = 'conta_erp10_salida_empresa' and column_name = 'en_prueba_item') then
    raise exception 'PRUEBA ALT7a · g: la vuelta atrás no lo dejó como estaba.'; end if;
end $$;
\echo 'PRUEBA ALT7a: todo bien (se deshace).'
rollback;
