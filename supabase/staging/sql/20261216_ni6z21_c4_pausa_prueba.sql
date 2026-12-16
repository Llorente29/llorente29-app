-- supabase/staging/sql/20261216_ni6z21_c4_pausa_prueba.sql
--
-- SOLO STAGING. Prueba del C4 (20261216T2100_ni6z21_c4_pausa_suscripciones), que el ensayo de staging pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK: staging no cambia. Con datos inventados (T11):
--   1. Abrir una tanda: las que se hacen quedan en curso; las que se saltan, cerradas con su porqué.
--   2. Una suscripción no puede estar en dos tandas a la vez.
--   3. Cerrar una fila hecha pone al día la copia de la suscripción (pausada, sin próximo cargo); una fila cerrada no
--      cambia y el registro no se borra.
--   4. Lo último de Sumied con cada suscripción (para reanudar) no cuenta las saltadas.
--   5. Una tanda cortada hace más de 15 minutos queda «sin respuesta» y no bloquea.
--   6. A quién va el aviso del cambio: los clientes con suscripción activa, con su día de cargo, y si ya lo tienen.
--   7. La pantalla: suscripciones activas y pausadas con lo último de Sumied, y el registro; nadie de fuera la ve.
--   8. La vuelta atrás, sobre estos datos: se van las tablas y las funciones; la copia de las suscripciones se queda.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA C4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cobro_pausa_empezar(uuid,text,text,jsonb,text,uuid)') is null then raise exception 'PRUEBA C4 · 0: falta la 2100 delante.'; end if;
end $$;
set local statement_timeout = '60s';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);

do $$
declare
  a uuid := 'c4a00000-0000-4000-8000-000000000001';
  e uuid := 'c4a00000-0000-4000-8000-000000000002';
  p1 uuid; p2 uuid; j jsonb; ok boolean; f1 uuid; n int;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba C4', 'prueba-c4');
  insert into public.company (id, account_id, legal_name, entity_kind) values (e, a, 'Autónoma de Prueba C4', 'self_employed');
  insert into public.party (account_id, name) values (a, 'Alfa Inventado C4') returning id into p1;
  insert into public.party (account_id, name) values (a, 'Beta Inventado C4') returning id into p2;
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (e, p1, a, 1, 'CU0000C4ALFA'), (e, p2, a, 2, 'CU0000C4BETA');
  insert into public.conta_cobro_dia_cargo (company_id, party_id, account_id, dia, origen) values (e, p1, a, 4, 'prueba');
  perform public.conta_gocardless_guardar_conexion(e, 'real', 'token-de-lectura-inventado-c4', 'Prueba');
  insert into public.conta_gc_suscripcion (company_id, gc_id, account_id, gc_cliente_id, nombre, importe, estado, proximo_cobro_fecha, proximo_cobro_importe) values
    (e, 'SB0000C4ALFA1', a, 'CU0000C4ALFA', 'Cuota', 53, 'active', '2027-01-04', 53),
    (e, 'SB0000C4ALFA2', a, 'CU0000C4ALFA', 'Laboral', 24.20, 'active', '2027-01-04', 24.20),
    (e, 'SB0000C4BETA1', a, 'CU0000C4BETA', 'Cuota', 60, 'paused', null, null),
    (e, 'SB0000C4VIEJA', a, 'CU0000C4BETA', 'Vieja', 10, 'cancelled', null, null);

  -- 1 · Abrir una tanda.
  j := public.conta_cobro_pausa_empezar(e, 'real', 'pausar', jsonb_build_array(
    jsonb_build_object('gc_suscripcion_id', 'SB0000C4ALFA1', 'gc_cliente_id', 'CU0000C4ALFA', 'cliente', 'Alfa', 'importe_cent', 5300, 'estado_gc_antes', 'active', 'proximo_antes', '2027-01-04', 'hacer', true),
    jsonb_build_object('gc_suscripcion_id', 'SB0000C4BETA1', 'gc_cliente_id', 'CU0000C4BETA', 'cliente', 'Beta', 'importe_cent', 6000, 'estado_gc_antes', 'paused', 'hacer', false, 'porque', 'Ya estaba pausada en GoCardless.')),
    'Prueba', null);
  f1 := (j->'filas'->>'SB0000C4ALFA1')::uuid;
  if f1 is null or (j->>'lote') is null then raise exception 'PRUEBA C4 · 1a: no devuelve la tanda.'; end if;
  if (select estado from public.conta_cobro_pausa where id = f1) <> 'en_curso' then raise exception 'PRUEBA C4 · 1b: la que se hace no queda en curso.'; end if;
  if (select estado || '|' || porque from public.conta_cobro_pausa where company_id = e and gc_suscripcion_id = 'SB0000C4BETA1') <> 'saltada|Ya estaba pausada en GoCardless.' then
    raise exception 'PRUEBA C4 · 1c: la saltada no queda cerrada con su porqué.'; end if;

  -- 2 · No en dos tandas a la vez.
  begin
    perform public.conta_cobro_pausa_empezar(e, 'real', 'pausar', jsonb_build_array(jsonb_build_object('gc_suscripcion_id', 'SB0000C4ALFA1', 'hacer', true)), 'Prueba', null);
    ok := false;
  exception when others then ok := sqlerrm like '%otra tanda%';
  end;
  if not ok then raise exception 'PRUEBA C4 · 2: la misma suscripción entra en dos tandas a la vez.'; end if;

  -- 3 · Cerrar la fila: la copia, al día; cerrada no cambia; no se borra.
  perform public.conta_cobro_pausa_acabar(f1, 'hecha', 'paused', null, '[{"id":"PM0000C4","importe_cent":5300,"fecha":"2027-01-04"}]'::jsonb, null);
  if (select estado || '|' || coalesce(proximo_cobro_fecha::text, '-') || '|' || coalesce(proximo_cobro_importe::text, '-') from public.conta_gc_suscripcion where company_id = e and gc_id = 'SB0000C4ALFA1') <> 'paused|-|-' then
    raise exception 'PRUEBA C4 · 3a: la copia no queda pausada y sin próximo cargo.'; end if;
  if (select jsonb_array_length(cargos_ya_creados) from public.conta_cobro_pausa where id = f1) <> 1 then raise exception 'PRUEBA C4 · 3b: no guarda los cargos ya creados.'; end if;
  begin perform public.conta_cobro_pausa_acabar(f1, 'fallo', null, null, null, 'otra vez'); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA C4 · 3c: una fila cerrada se vuelve a cerrar.'; end if;
  begin update public.conta_cobro_pausa set porque = 'cambiado' where id = f1; ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA C4 · 3d: una fila cerrada cambia.'; end if;
  begin delete from public.conta_cobro_pausa where id = f1; ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'PRUEBA C4 · 3e: el registro se borra.'; end if;

  -- 4 · Lo último de Sumied: la pausa de Alfa1, nada de Beta1 (solo saltada).
  j := public.conta_cobro_pausa_ultimo(e, array['SB0000C4ALFA1', 'SB0000C4BETA1']);
  if j->'SB0000C4ALFA1' <> '{"accion":"pausar","estado":"hecha"}'::jsonb or j ? 'SB0000C4BETA1' then raise exception 'PRUEBA C4 · 4: lo último de Sumied (%).', j; end if;

  -- 5 · Una tanda cortada no bloquea para siempre.
  insert into public.conta_cobro_pausa (lote, company_id, account_id, entorno, accion, estado, gc_suscripcion_id, creado_at)
    values (gen_random_uuid(), e, a, 'real', 'pausar', 'en_curso', 'SB0000C4ALFA2', now() - interval '20 minutes');
  j := public.conta_cobro_pausa_empezar(e, 'real', 'pausar', jsonb_build_array(jsonb_build_object('gc_suscripcion_id', 'SB0000C4ALFA2', 'hacer', true)), 'Prueba', null);
  select count(*) into n from public.conta_cobro_pausa where company_id = e and gc_suscripcion_id = 'SB0000C4ALFA2' and estado = 'sin_respuesta';
  if n <> 1 then raise exception 'PRUEBA C4 · 5: la tanda cortada no queda sin respuesta.'; end if;

  -- 6 · A quién va el aviso del cambio: solo Alfa (la única con una suscripción activa), con su día 4.
  update public.conta_gc_suscripcion set estado = 'active' where company_id = e and gc_id = 'SB0000C4ALFA1';
  j := public.conta_cobro_cambio_clientes(e);
  if jsonb_array_length(j) <> 1 or j->0->>'gc_cliente_id' <> 'CU0000C4ALFA' or (j->0->>'party_id')::uuid <> p1 or (j->0->>'dia')::int <> 4
     or (j->0->>'subs')::int <> 2 or (j->0->>'al_mes_cent')::int <> 7720 or j->0->>'avisado_at' is not null then
    raise exception 'PRUEBA C4 · 6a: destinatarios del aviso (%).', j; end if;
  insert into public.conta_cobro_aviso_cambio (company_id, gc_cliente_id, account_id, party_id, para) values (e, 'CU0000C4ALFA', a, p1, 'alfa@inventado.test');
  if public.conta_cobro_cambio_clientes(e)->0->>'avisado_a' <> 'alfa@inventado.test' then raise exception 'PRUEBA C4 · 6b: no dice que ya tiene su aviso.'; end if;
  begin insert into public.conta_cobro_aviso_cambio (company_id, gc_cliente_id, account_id, para) values (e, 'CU0000C4ALFA', a, 'otra@inventado.test'); ok := false;
  exception when unique_violation then ok := true; end;
  if not ok then raise exception 'PRUEBA C4 · 6c: un cliente recibe dos avisos del cambio.'; end if;

  -- 7 · La pantalla, con el servicio (en la base es lo mismo que una persona de la cuenta).
  j := public.conta_cobro_pausa_lista(e);
  if jsonb_array_length(j->'suscripciones') <> 3 then raise exception 'PRUEBA C4 · 7a: la lista no son las activas y pausadas (%).', jsonb_array_length(j->'suscripciones'); end if;
  if (select x->'ultimo'->>'accion' from jsonb_array_elements(j->'suscripciones') x where x->>'gc_id' = 'SB0000C4ALFA1') <> 'pausar' then raise exception 'PRUEBA C4 · 7b: no dice lo último de Sumied.'; end if;
  if jsonb_array_length(j->'registro') < 4 or (j->>'avisados')::int <> 1 then raise exception 'PRUEBA C4 · 7c: el registro o los avisados.'; end if;
  if (j->>'entorno') <> 'real' then raise exception 'PRUEBA C4 · 7d: el entorno.'; end if;
end $$;

-- 7e · Como usuario de otra cuenta: no ve la lista ni el registro, y no puede abrir ni cerrar tandas.
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c4a00000-0000-4000-8000-0000000000ff"}', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', 'c4a00000-0000-4000-8000-0000000000ff', true);
set local role authenticated;
do $$ declare ok boolean; begin
  if public.conta_cobro_pausa_lista('c4a00000-0000-4000-8000-000000000002') is not null then raise exception 'PRUEBA C4 · 7e: alguien de fuera ve la lista.'; end if;
  if exists (select 1 from public.conta_cobro_pausa where company_id = 'c4a00000-0000-4000-8000-000000000002') then raise exception 'PRUEBA C4 · 7f: alguien de fuera ve el registro.'; end if;
  begin perform public.conta_cobro_pausa_empezar('c4a00000-0000-4000-8000-000000000002', 'real', 'pausar', '[]'::jsonb, 'x', null); ok := false;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA C4 · 7g: un usuario abre una tanda.'; end if;
  begin perform public.conta_cobro_cambio_clientes('c4a00000-0000-4000-8000-000000000002'); ok := false;
  exception when insufficient_privilege then ok := true; end;
  if not ok then raise exception 'PRUEBA C4 · 7h: un usuario lee los destinatarios del aviso.'; end if;
end $$;
reset role;

-- 8 · La vuelta atrás.
\i supabase/vuelta-atras/20261216T2100_ni6z21_c4_pausa_suscripciones.down.sql
do $$ begin
  if to_regclass('public.conta_cobro_pausa') is not null or to_regclass('public.conta_cobro_aviso_cambio') is not null
     or to_regprocedure('public.conta_cobro_pausa_lista(uuid)') is not null then raise exception 'PRUEBA C4 · 8a: la vuelta atrás deja algo.'; end if;
  if (select count(*) from public.conta_gc_suscripcion where company_id = 'c4a00000-0000-4000-8000-000000000002') <> 4 then raise exception 'PRUEBA C4 · 8b: la vuelta atrás toca la copia de las suscripciones.'; end if;
end $$;

select 'PRUEBA C4: todo en verde' as resultado;
rollback;
