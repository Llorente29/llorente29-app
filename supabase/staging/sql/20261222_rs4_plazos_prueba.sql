-- supabase/staging/sql/20261222_rs4_plazos_prueba.sql
--
-- SOLO STAGING. Prueba de RS4 (20261222T2100_rs4_plazos), cuenta A de pruebas, cliente inventado (T11), ROLLBACK.
--   1. La 2100, dos veces. Apagado: no se da ningún plan; sin planes, el aviso y la suspensión se apuntan como siempre.
--   2. Encendido: los límites (2 o 3, mínimo, suma al céntimo, fechas) y un plan bueno. Uno abierto y uno al año.
--   3. Al día: no sale aviso, suspensión ni aviso solo, y no se vuelve a pasar.
--   4. Incumplido sin un euro: el recobro sigue. Con dinero suyo o pago a cuenta: no se reclama el total, tampoco al cerrar. Pagado
--      entero sin registrar: frenado (aviso, enlace y portal). Registrada la cuota: libre.
--   5. La vuelta atrás y otra vez la 2100.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA RS4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';

\i supabase/migrations/20261222T2100_rs4_plazos.sql
\i supabase/migrations/20261222T2100_rs4_plazos.sql

create temp table _g (clave text primary key, v text) on commit drop;

do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_p uuid := gen_random_uuid(); v_c uuid; v_u uuid; x record;
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_total int; v_plan uuid; v_bien jsonb; j jsonb; m text; v_nota uuid;
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  if v_e is null then raise exception 'PRUEBA RS4: la cuenta A no tiene empresa.'; end if;
  for x in select user_id from public.user_profiles where account_id = v_acc and active order by created_at loop
    perform set_config('request.jwt.claims', json_build_object('sub', x.user_id, 'role', 'authenticated')::text, true);
    if public.current_user_is_admin_of(v_acc) then v_u := x.user_id; exit; end if;
  end loop;
  if v_u is null then raise exception 'PRUEBA RS4: la cuenta A de pruebas no tiene administrador.'; end if;

  insert into public.party (id, account_id, name) values (v_p, v_acc, 'Cliente Inventado Plazos');
  insert into public.conta_recobro_ajuste (company_id, account_id, avisos, cada_dias, suspension_dia, avisos_solos, reclamar_solo, semaforo_suspension, plazos, plazos_max, plazos_min_cent, plazos_al_anio)
  values (v_e, v_acc, 3, 3, 18, true, true, false, null, null, null, null)
  on conflict (company_id) do update set avisos = 3, cada_dias = 3, suspension_dia = 18, avisos_solos = true, reclamar_solo = true,
    semaforo_suspension = false, plazos = null, plazos_max = null, plazos_min_cent = null, plazos_al_anio = null;
  insert into public.conta_recibo_control (account_id, company_id, party_id, mes, estado, devuelto_cent, devuelto_el, lineas)
  values (v_acc, v_e, v_p, '2027-01', 'devuelto', 13000, v_hoy - 10,
    jsonb_build_array(jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS41', 'clase', 'devuelto', 'cent', 13000, 'fecha', v_hoy - 10)))
  returning id into v_c;
  v_total := public._conta_recobro_tope(v_c);
  if v_total < 9000 then raise exception 'PRUEBA RS4: el recibo inventado debe poco: %', v_total; end if;
  v_bien := jsonb_build_array(
    jsonb_build_object('fecha', v_hoy, 'cent', v_total - 2 * (v_total / 3)),
    jsonb_build_object('fecha', v_hoy + 30, 'cent', v_total / 3),
    jsonb_build_object('fecha', v_hoy + 60, 'cent', v_total / 3));

  -- 1 · Apagado: ningún plan; el aviso y la suspensión se apuntan como siempre.
  begin perform public.conta_recobro_plan_crear(v_c, v_bien); raise exception 'RS4 · 1: apagado y dio un plan.';
  exception when sqlstate '23514' then null; end;
  insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado) values (v_acc, v_e, v_c, 1, 3, 'x@ejemplo.invalid', 'enviado');
  insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para) values (v_acc, v_e, v_c, 'x@ejemplo.invalid');
  delete from public.conta_recobro_suspension where recibo_id = v_c;
  delete from public.conta_recobro_aviso where recibo_id = v_c;
  if public._conta_recobro_plan_freno(v_e, v_p) is not null then raise exception 'RS4 · 1: sin planes hay freno.'; end if;

  -- 2 · Encendido: los límites.
  perform public.conta_recobro_plazos_ajuste(v_e, true);
  foreach j in array array[
      jsonb_build_array(jsonb_build_object('fecha', v_hoy, 'cent', v_total)),
      jsonb_build_array(jsonb_build_object('fecha', v_hoy, 'cent', v_total - 2000), jsonb_build_object('fecha', v_hoy + 30, 'cent', 2000)),
      jsonb_build_array(jsonb_build_object('fecha', v_hoy, 'cent', v_total - 4000), jsonb_build_object('fecha', v_hoy + 30, 'cent', 3999)),
      jsonb_build_array(jsonb_build_object('fecha', v_hoy - 1, 'cent', v_total - 4000), jsonb_build_object('fecha', v_hoy + 30, 'cent', 4000)),
      jsonb_build_array(jsonb_build_object('fecha', v_hoy, 'cent', v_total - 4000), jsonb_build_object('fecha', v_hoy, 'cent', 4000)),
      jsonb_build_array(jsonb_build_object('fecha', v_hoy, 'cent', v_total - 4000), jsonb_build_object('fecha', v_hoy + 101, 'cent', 4000))] loop
    begin perform public.conta_recobro_plan_crear(v_c, j); raise exception 'RS4 · 2: se aceptó un plan fuera de límites: %', j;
    exception when sqlstate '22023' then null; end;
  end loop;
  v_plan := (public.conta_recobro_plan_crear(v_c, v_bien, 'Acordado por teléfono (inventado)')->>'plan')::uuid;
  begin perform public.conta_recobro_plan_crear(v_c, v_bien); raise exception 'RS4 · 2: dos planes abiertos.';
  exception when sqlstate '23505' then null; end;

  -- 3 · Al día: no sale nada.
  if public._conta_recobro_plan_como_va(v_plan)->>'estado' <> 'al_dia' then raise exception 'RS4 · 3: %', public._conta_recobro_plan_como_va(v_plan); end if;
  begin
    insert into public.conta_recobro_aviso (account_id, company_id, recibo_id, n, de, para, estado) values (v_acc, v_e, v_c, 1, 3, 'x@ejemplo.invalid', 'enviado');
    raise exception 'RS4 · 3: salió un aviso con el plan al día.';
  exception when sqlstate '23514' then if sqlerrm not like 'No ha salido nada.%' then raise exception 'RS4 · 3: mensaje: %', sqlerrm; end if; end;
  begin
    insert into public.conta_recobro_suspension (account_id, company_id, recibo_id, para) values (v_acc, v_e, v_c, 'x@ejemplo.invalid');
    raise exception 'RS4 · 3: se suspendió con el plan al día.';
  exception when sqlstate '23514' then null; end;
  m := public._conta_recobro_auto_motivo(v_c);
  if m not like 'Tiene un plan de pagos al día%' then raise exception 'RS4 · 3: aviso solo: %', m; end if;
  -- _conta_recibo_devuelto_opciones: la nota devuelta de un cliente con plan no se vuelve a pasar.
  insert into public.conta_recibo (account_id, company_id, party_id, mes, clave, total_cent, estado)
  values (v_acc, v_e, v_p, '2027-01', 'recibo:' || v_e || ':' || v_p || ':2027-01', 13000, 'devuelto') returning id into v_nota;
  m := public._conta_recibo_devuelto_opciones(v_nota)->'pasar'->>'porque';
  if m is null or m not like 'Tiene un plan de pagos%' then raise exception 'RS4 · 3: volver a pasar: %', m; end if;

  -- 4a · Incumplido sin pagar nada: libre.
  update public.conta_recobro_plan set creado_at = now() - interval '40 days',
    plazos = jsonb_set(plazos, '{0,fecha}', to_jsonb(v_hoy - 4)) where id = v_plan;
  if public._conta_recobro_plan_como_va(v_plan)->>'estado' <> 'fallado' or public._conta_recobro_plan_freno(v_e, v_p) is not null then
    raise exception 'RS4 · 4a: %', public._conta_recobro_plan_como_va(v_plan); end if;
  -- Tres días de margen: con el plazo de hace 3 días sigue al día.
  update public.conta_recobro_plan set plazos = jsonb_set(plazos, '{0,fecha}', to_jsonb(v_hoy - 3)) where id = v_plan;
  if public._conta_recobro_plan_como_va(v_plan)->>'estado' <> 'al_dia' then raise exception 'RS4 · 4a: el margen de 3 días no vale.'; end if;

  -- 4b · Incumplido sin pagos apuntados pero con dinero suyo sin atribuir: tampoco se reclama.
  update public.conta_recobro_plan set plazos = jsonb_set(plazos, '{0,fecha}', to_jsonb(v_hoy - 4)) where id = v_plan;
  insert into public.conta_banco_cobro_tarjeta (company_id, pagado_en, importe, account_id, crm_id, etapa, party_id, estado, porque)
  values (v_e, now() - interval '1 day', 45, v_acc, 'RS4-INV', 'enlace_pago', v_p, 'casado', 'inventado');
  m := public._conta_recobro_plan_freno(v_e, v_p);
  if m is null or m not like 'Incumplió%' then raise exception 'RS4 · 4b: dinero sin atribuir: %', m; end if;
  begin perform public.conta_recobro_plan_cerrar(v_plan, 'Motivo inventado de cierre'); raise exception 'RS4 · 4b: cerró con dinero sin apuntar.';
  exception when sqlstate '23514' then null; end;
  -- Cerrado sin ver el dinero (llegó después a la pantalla): sigue frenado.
  update public.conta_recobro_plan set cerrado_at = now() where id = v_plan;
  if public._conta_recobro_plan_freno(v_e, v_p) not like 'Se cerró%' then raise exception 'RS4 · 4b: cerrado con dinero y libre.'; end if;
  update public.conta_recobro_plan set cerrado_at = null where id = v_plan;

  -- 4c · Apuntado parte: al fallar y al cerrar sigue frenado; quitado el pago y cerrado, libre.
  begin perform public.conta_recobro_plan_pago_apuntar(v_plan, v_total + 1, v_hoy); raise exception 'RS4 · 4c: apuntó de más.';
  exception when sqlstate '22023' then null; end;
  perform public.conta_recobro_plan_pago_apuntar(v_plan, 1000, v_hoy);
  if public._conta_recobro_plan_freno(v_e, v_p) not like 'Ha pagado 10,00 €%' then raise exception 'RS4 · 4c: %', public._conta_recobro_plan_freno(v_e, v_p); end if;
  begin perform public.conta_recobro_plan_cerrar(v_plan, 'x'); raise exception 'RS4 · 4c: cerró sin motivo.';
  exception when sqlstate '22023' then null; end;
  perform public.conta_recobro_plan_cerrar(v_plan, 'Motivo inventado de cierre');
  if public._conta_recobro_plan_freno(v_e, v_p) is null then raise exception 'RS4 · 4c: cerrado con pago a cuenta y reclama el total.'; end if;
  begin perform public.conta_recobro_plan_crear(v_c, v_bien); raise exception 'RS4 · 4c: otro plan por el total con pago a cuenta.';
  exception when sqlstate '23505' then null; end;
  perform public.conta_recobro_plan_pago_quitar((select id from public.conta_recobro_plan_pago where plan_id = v_plan));
  -- Sin pagos pero con dinero visto: frenado hasta que alguien confirme que no es del plan.
  if public._conta_recobro_plan_freno(v_e, v_p) not like 'Se cerró%' then raise exception 'RS4 · 4c: %', public._conta_recobro_plan_freno(v_e, v_p); end if;
  perform public.conta_recobro_plan_cerrar(v_plan, 'Ese dinero es de otra cosa (inventado)', true);
  if public._conta_recobro_plan_freno(v_e, v_p) is not null then raise exception 'RS4 · 4c: sin pagos, confirmado, y sigue el freno.'; end if;
  delete from public.conta_banco_cobro_tarjeta where company_id = v_e and crm_id = 'RS4-INV';
  begin perform public.conta_recobro_plan_crear(v_c, v_bien); raise exception 'RS4 · 4c: dos planes en un año.';
  exception when sqlstate '23514' then null; end;

  -- 4d · Pagado entero pero sin registrar: sigue frenado. Registrada la cuota: saldado y libre.
  update public.conta_recobro_plan set cerrado_at = null, plazos = v_bien, creado_at = now() - interval '2 days' where id = v_plan;
  perform public.conta_recobro_plan_pago_apuntar(v_plan, (v_bien->0->>'cent')::int, v_hoy);
  perform public.conta_recobro_plan_pago_apuntar(v_plan, (v_bien->1->>'cent')::int, v_hoy);
  perform public.conta_recobro_plan_pago_apuntar(v_plan, (v_bien->2->>'cent')::int, v_hoy);
  if public._conta_recobro_plan_como_va(v_plan)->>'estado' <> 'pagado' or public._conta_recobro_plan_freno(v_e, v_p) not like 'Ha pagado el plan entero%' then
    raise exception 'RS4 · 4d: pagado sin registrar: %', public._conta_recobro_plan_como_va(v_plan); end if;
  if public._conta_recobro_auto_motivo(v_c) not like 'Ha pagado el plan%' then raise exception 'RS4 · 4d: saldría solo.'; end if;
  begin
    insert into public.conta_enlace_pago (account_id, company_id, token, recibo_id, importe_cent) values (v_acc, v_e, repeat('b', 64), v_c, v_total);
    raise exception 'RS4 · 4d: se preparó un enlace por el total.';
  exception when sqlstate '23514' then null; end;
  if jsonb_array_length(public._conta_portal_devueltos(v_acc, v_p)) <> 0 then raise exception 'RS4 · 4d: el portal ofrece pagar el total.'; end if;
  perform public.conta_portal_avisos_pendientes(5);
  -- Dos meses: registrada solo una de las cuotas del plan, no se libera.
  update public.conta_recobro_plan set gc_ids = gc_ids || 'PM0000RS42'::text where id = v_plan;
  update public.conta_recibo_control set lineas = lineas || jsonb_build_object('via', 'gocardless', 'id', 'PM0000RS42', 'clase', 'devuelto', 'cent', 9000, 'fecha', v_hoy - 5) where id = v_c;
  update public.conta_recibo_control set lineas = jsonb_set(lineas, '{0,pagado_el}', to_jsonb(v_hoy)) where id = v_c;
  if public._conta_recobro_plan_freno(v_e, v_p) is null then raise exception 'RS4 · 4d: una de dos cuotas registrada y libre.'; end if;
  update public.conta_recibo_control set lineas = jsonb_set(lineas, '{1,pagado_el}', to_jsonb(v_hoy)) where id = v_c;
  if public._conta_recobro_plan_como_va(v_plan)->>'estado' <> 'saldado' or public._conta_recobro_plan_freno(v_e, v_p) is not null then
    raise exception 'RS4 · 4d: registrado y sigue: %', public._conta_recobro_plan_como_va(v_plan); end if;
  j := public.conta_recobro_planes(v_e);
  if not (j->>'encendido')::boolean or not exists (select 1 from jsonb_array_elements(j->'planes') k where k->>'id' = v_plan::text and k->>'estado' = 'saldado') then
    raise exception 'RS4 · 4d: la lectura: %', j; end if;
  perform set_config('rs4.empresa', v_e::text, true);
end $$;

-- Como usuario de la cuenta: lee sus planes, pero no escribe las tablas a mano ni llama a las funciones internas.
set local role authenticated;
do $$
declare v_e uuid := current_setting('rs4.empresa')::uuid;
begin
  if jsonb_array_length(public.conta_recobro_planes(v_e)->'planes') < 1 then raise exception 'RS4 · usuario: no ve sus planes.'; end if;
  begin update public.conta_recobro_plan set total_cent = 1 where company_id = v_e; raise exception 'RS4 · usuario: cambió un plan a mano.';
  exception when insufficient_privilege then null; end;
  begin perform public._conta_recobro_plan_freno(v_e, gen_random_uuid()); raise exception 'RS4 · usuario: llamó a una función interna.';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- 5 · La vuelta atrás y otra vez la 2100.
delete from public.conta_recobro_plan where party_id in (select id from public.party where name = 'Cliente Inventado Plazos');
\i supabase/vuelta-atras/20261222T2100_rs4_plazos.down.sql
do $$ begin
  if to_regclass('public.conta_recobro_plan') is not null or to_regprocedure('public._conta_recobro_plan_freno(uuid,uuid)') is not null
     or exists (select 1 from pg_trigger where tgname in ('conta_recobro_aviso_plazos', 'conta_recobro_suspension_plazos', 'conta_enlace_pago_plazos'))
     or exists (select 1 from information_schema.columns where table_name = 'conta_recobro_ajuste' and column_name = 'plazos')
     or exists (select 1 from pg_proc where oid in ('public._conta_recobro_auto_motivo(uuid)'::regprocedure, 'public._conta_recibo_devuelto_opciones(uuid)'::regprocedure,
                 'public._conta_portal_devueltos(uuid,uuid)'::regprocedure, 'public.conta_portal_avisos_pendientes(integer)'::regprocedure) and prosrc like '%RS4%') then
    raise exception 'RS4 · 5: la vuelta atrás dejó cosas.';
  end if;
end $$;
\i supabase/migrations/20261222T2100_rs4_plazos.sql
rollback;
\echo PRUEBA RS4 EN VERDE
