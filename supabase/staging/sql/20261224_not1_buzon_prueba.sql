-- supabase/staging/sql/20261224_not1_buzon_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de NOT1 (20261224T2030_4ujgub_not1_buzon), que el ensayo pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK. Nombra lo que añade o cambia: public.conta_cyn_notificacion_aviso,
-- public._conta_cyn_estado_ver(text, timestamptz, text), public.conta_cyn_buzon(uuid, boolean), public.conta_cyn_plazo_desde(uuid, text, date),
-- public._conta_cyn_responsable(uuid, uuid, text), public._conta_cyn_es_mia(uuid), public.conta_cyn_poner_plazo(uuid, date, text, date),
-- public.conta_cyn_apuntar(uuid, jsonb), public.conta_cyn_asignar(uuid, uuid, uuid), public.conta_cyn_archivar(uuid, boolean),
-- public._conta_cyn_avisar_a(uuid, uuid, uuid, text, text), public.conta_cyn_avisar_plazos(), public.conta_cyn_ficha(uuid, uuid),
-- public._conta_crm_veo(text, uuid), public._conta_crm_cuenta_de(text, uuid) y public._conta_crm_alta_apuntar().
--
-- Cuenta A de la semilla C01 (administradora a1, empleada a6) y la B (b1). Datos inventados. Por sus CAMINOS:
--   1 · A mano, sin abrir: diez días para abrirla y quien la lleva. A mano y ya abierta: su plazo y su tarea, con el cliente.
--   2 · Lo que no vale: sin cliente, el de otra cuenta, fechas del futuro, sin persona.
--   3 · Cambiar el plazo mueve la misma tarea; quitarlo la cancela. El plazo propuesto por la tabla.
--   4 · La que llega de fuera sin cliente: «por revisar», no admite plazo hasta decir de quién es, y entonces pasa a su responsable.
--   5 · Archivar y recuperar; recuperar una contestada le devuelve el plazo y otra tarea.
--   6 · Los documentos los ve quien ve la notificación, y B no ve nada de A.
--   7 · Los avisos: uno por fecha y umbral, sin repetir; el día antes, también por correo interno, sin el nombre del cliente; otra fecha, otro
--       aviso; cerrada, ninguno; sin nadie que la lleve, a los administradores. Una persona no los lanza.
--   8 · El buzón enseña todo lo pendiente y dice cuánto cerrado antiguo no enseña.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA NOT1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_avisar_plazos()') is null then raise exception 'PRUEBA NOT1 · 0: falta la 2030 delante.'; end if;
end $$;
-- Lo que ya hubiera en esta base no cuenta.
delete from public.conta_cyn_notificacion where account_id in ('c01a0000-0000-4000-8000-00000000000a', 'c01b0000-0000-4000-8000-00000000000b');

create temporary table not1 (k text primary key, ref uuid, t text) on commit drop;
grant all on not1 to authenticated;
do $$
declare p uuid; k text;
begin
  foreach k in array array['uno', 'dos', 'ajeno'] loop
    insert into public.party (account_id, name, source)
      values (case k when 'ajeno' then 'c01b0000-0000-4000-8000-00000000000b' else 'c01a0000-0000-4000-8000-00000000000a' end::uuid, 'Cliente Inventado ' || k || ' SL', 'manual') returning id into p;
    insert into not1 values (k, p);
  end loop;
  insert into public.conta_cyn_ajuste (account_id, responsable_id) values ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a1')
    on conflict (account_id) do update set responsable_id = excluded.responsable_id, plazo_aviso_dias = default, correo_un_dia = true, margen_dias = default, plazos = default;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);

-- ── 1 a 3 ──
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; hoy date := (now() at time zone 'Europe/Madrid')::date;
  uno uuid := (select ref from not1 where k = 'uno'); j jsonb; n public.conta_cyn_notificacion; t public.conta_crm_tarea; v_tarea uuid; caso jsonb;
begin
  j := public.conta_cyn_apuntar(a, jsonb_build_object('party_id', uno, 'organismo', 'Organismo inventado', 'asunto', 'Sin abrir', 'puesta_el', hoy - 2));
  select * into n from public.conta_cyn_notificacion where id = (j ->> 'id')::uuid;
  if n.estado <> 'sin_abrir' or (n.abrir_hasta at time zone 'Europe/Madrid')::date <> hoy + 8 or n.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a1'::uuid
     or n.tarea_id is not null then raise exception 'PRUEBA NOT1 · 1a: %', to_jsonb(n); end if;
  insert into not1 values ('sin_abrir', n.id);

  j := public.conta_cyn_apuntar(a, jsonb_build_object('party_id', uno, 'organismo', 'Organismo inventado', 'tipo', 'requerimiento', 'asunto', 'Ya abierta', 'puesta_el', hoy - 5,
                                                      'abierta_el', hoy - 3, 'plazo_hasta', hoy + 20, 'responsable_id', 'c01a0000-0000-4000-8000-0000000000a6'));
  select * into n from public.conta_cyn_notificacion where id = (j ->> 'id')::uuid;
  select * into t from public.conta_crm_tarea where id = n.tarea_id;
  if n.estado <> 'abierta' or n.plazo_hasta <> hoy + 20 or (n.abierta_at at time zone 'Europe/Madrid')::date <> hoy - 3 or n.abierta_por is distinct from auth.uid()
     or t.party_id is distinct from uno or t.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a6'::uuid or (t.vence_at at time zone 'Europe/Madrid')::date <> hoy + 17 then
    raise exception 'PRUEBA NOT1 · 1b: % %', to_jsonb(n), to_jsonb(t); end if;
  insert into not1 values ('abierta', n.id); v_tarea := t.id;

  foreach caso in array array[
      jsonb_build_object('organismo', 'x', 'asunto', 'x'),
      jsonb_build_object('organismo', 'x', 'asunto', 'x', 'party_id', (select ref from not1 where k = 'ajeno')),
      jsonb_build_object('organismo', 'x', 'asunto', 'x', 'party_id', uno, 'puesta_el', hoy + 1),
      jsonb_build_object('organismo', 'x', 'asunto', 'x', 'party_id', uno, 'puesta_el', hoy - 1, 'abierta_el', hoy - 2),
      jsonb_build_object('organismo', 'x', 'asunto', 'x', 'party_id', uno, 'puesta_el', hoy - 1, 'abierta_el', hoy, 'plazo_hasta', hoy - 1),
      jsonb_build_object('organismo', 'x', 'asunto', 'x', 'party_id', uno, 'responsable_id', 'c01b0000-0000-4000-8000-0000000000b1')] loop
    begin perform public.conta_cyn_apuntar(a, caso); raise exception 'PRUEBA NOT1 · 2: ha entrado %', caso;
    exception when invalid_parameter_value then null; end;
  end loop;

  perform public.conta_cyn_poner_plazo(n.id, hoy + 10, 'leido');
  select * into n from public.conta_cyn_notificacion where id = n.id; select * into t from public.conta_crm_tarea where id = v_tarea;
  if n.tarea_id is distinct from v_tarea or n.plazo_origen <> 'leido' or (n.abierta_at at time zone 'Europe/Madrid')::date <> hoy - 3 or (t.vence_at at time zone 'Europe/Madrid')::date <> hoy + 7 then
    raise exception 'PRUEBA NOT1 · 3a: cambiar el plazo tenía que mover la misma tarea: % %', to_jsonb(n), to_jsonb(t); end if;
  perform public.conta_cyn_poner_plazo(n.id, null, 'persona');
  if (select estado from public.conta_crm_tarea where id = v_tarea) <> 'cancelada' or (select tarea_id from public.conta_cyn_notificacion where id = n.id) is not null then
    raise exception 'PRUEBA NOT1 · 3b: sin plazo, la tarea se cancela'; end if;
  perform public.conta_cyn_poner_plazo(n.id, hoy + 10, 'persona');
  if not exists (select 1 from public.conta_cyn_notificacion x join public.conta_crm_tarea y on y.id = x.tarea_id where x.id = n.id and y.id <> v_tarea and y.hecha_at is null) then
    raise exception 'PRUEBA NOT1 · 3c: con plazo otra vez, otra tarea'; end if;
  j := public.conta_cyn_plazo_desde(a, 'requerimiento', date '2027-02-01');
  if (j ->> 'dias')::int <= 0 or (j ->> 'hasta')::date <= date '2027-02-01' + (j ->> 'dias')::int - 1 then raise exception 'PRUEBA NOT1 · 3d: %', j; end if;
end $$;

-- ── 4 · Llega de fuera, sin cliente ──
reset role;
select set_config('request.jwt.claims', '', true);
do $$ declare v uuid; begin
  begin perform public.conta_cyn_apuntar('c01a0000-0000-4000-8000-00000000000a', jsonb_build_object('party_id', (select ref from not1 where k = 'uno'), 'organismo', 'x', 'asunto', 'x'));
    raise exception 'PRUEBA NOT1 · 2b: se ha apuntado sin persona'; exception when insufficient_privilege then null; end;
  begin perform public.conta_cyn_poner_plazo((select ref from not1 where k = 'sin_abrir'), null, 'persona');
    raise exception 'PRUEBA NOT1 · 2c: se ha abierto sola'; exception when insufficient_privilege then null; end;
  insert into public.conta_cyn_notificacion (account_id, organismo, asunto, puesta_at, abrir_hasta, origen, origen_ref, notificado, estado_origen)
    values ('c01a0000-0000-4000-8000-00000000000a', 'Organismo inventado', 'De fuera', now() - interval '1 day', now() + interval '9 days', 'msnotifica', 'not1', 'INVENTADO DOS', 'ACEPTADA') returning id into v;
  insert into not1 values ('fuera', v);
  insert into public.conta_crm_archivo (account_id, objeto, objeto_id, ruta, nombre) values ('c01a0000-0000-4000-8000-00000000000a', 'notificacion', v, 'c01a0000-0000-4000-8000-00000000000a/not1/1.pdf', 'n.pdf');
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen)
    values ('c01a0000-0000-4000-8000-00000000000a', (select ref from not1 where k = 'dos'), 'fiscal', 'c01a0000-0000-4000-8000-0000000000a6', 'vigente', 'sumied');
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; hoy date := (now() at time zone 'Europe/Madrid')::date; v uuid := (select ref from not1 where k = 'fuera');
  dos uuid := (select ref from not1 where k = 'dos'); f jsonb; n public.conta_cyn_notificacion; v_t uuid;
begin
  select x into f from jsonb_array_elements(public.conta_cyn_buzon(a) -> 'filas') x where (x ->> 'id')::uuid = v;
  if f ->> 'estado' <> 'por_revisar' or f ->> 'cliente' is not null or f ->> 'notificado' <> 'INVENTADO DOS' or (f ->> 'documentos')::int <> 1 then raise exception 'PRUEBA NOT1 · 4a: %', f; end if;
  begin perform public.conta_cyn_poner_plazo(v, hoy + 10, 'persona'); raise exception 'PRUEBA NOT1 · 4b: ha admitido plazo sin cliente';
  exception when invalid_parameter_value then null; end;
  begin perform public.conta_cyn_asignar(v, (select ref from not1 where k = 'ajeno')); raise exception 'PRUEBA NOT1 · 4c: cliente de otra cuenta';
  exception when invalid_parameter_value then null; end;
  perform public.conta_cyn_asignar(v, dos);
  select * into n from public.conta_cyn_notificacion where id = v;
  if n.party_id is distinct from dos or n.responsable_id is distinct from 'c01a0000-0000-4000-8000-0000000000a6'::uuid then raise exception 'PRUEBA NOT1 · 4d: %', to_jsonb(n); end if;
  if (select x ->> 'estado_ver' from jsonb_array_elements(public.conta_cyn_ficha(a, dos) -> 'notificaciones') x) <> 'por_revisar' then raise exception 'PRUEBA NOT1 · 4e: la ficha'; end if;
  perform public.conta_cyn_poner_plazo(v, hoy + 1, 'leido', hoy);
  select * into n from public.conta_cyn_notificacion where id = v;
  if n.estado <> 'abierta' or n.tarea_id is null then raise exception 'PRUEBA NOT1 · 4f: %', to_jsonb(n); end if;
  perform public.conta_cyn_asignar(v, null, 'c01a0000-0000-4000-8000-0000000000a1');
  if (select responsable_id from public.conta_crm_tarea where id = n.tarea_id) <> 'c01a0000-0000-4000-8000-0000000000a1' then raise exception 'PRUEBA NOT1 · 4g: la tarea va con la notificación'; end if;

  -- ── 5 ──
  v := (select ref from not1 where k = 'abierta'); v_t := (select tarea_id from public.conta_cyn_notificacion where id = v);
  perform public.conta_cyn_archivar(v);
  if (select estado from public.conta_crm_tarea where id = v_t) <> 'cancelada' then raise exception 'PRUEBA NOT1 · 5a: archivar cancela su tarea'; end if;
  perform public.conta_cyn_archivar(v, false);
  perform public.conta_cyn_contestar(v);
  perform public.conta_cyn_archivar(v, false);
  select * into n from public.conta_cyn_notificacion where id = v;
  if n.estado <> 'abierta' or n.contestada_at is not null or n.plazo_hasta <> hoy + 10
     or not exists (select 1 from public.conta_crm_tarea where id = n.tarea_id and hecha_at is null and estado is distinct from 'cancelada') then raise exception 'PRUEBA NOT1 · 5b: %', to_jsonb(n); end if;
end $$;

-- ── 6 ──
do $$ begin
  if (select count(*) from public.conta_crm_archivo where objeto = 'notificacion') <> 1 then raise exception 'PRUEBA NOT1 · 6a: a1 no ve el documento'; end if;
  begin perform public.conta_cyn_avisar_plazos(); raise exception 'PRUEBA NOT1 · 7z: una persona lanza los avisos'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01b0000-0000-4000-8000-0000000000b1", "role": "authenticated"}', true);
do $$ declare v uuid := (select ref from not1 where k = 'fuera'); begin
  if exists (select 1 from public.conta_crm_archivo where objeto_id = v) or public._conta_crm_veo('notificacion', v)
     or jsonb_array_length(public.conta_cyn_buzon('c01a0000-0000-4000-8000-00000000000a') -> 'filas') <> 0 then raise exception 'PRUEBA NOT1 · 6b: B ve lo de A'; end if;
  begin perform public.conta_cyn_archivar(v); raise exception 'PRUEBA NOT1 · 6c: B archiva lo de A'; exception when no_data_found then null; end;
  begin perform public._conta_cyn_responsable('c01a0000-0000-4000-8000-00000000000a', null, 'otra'); raise exception 'PRUEBA NOT1 · 6d: B pregunta por A'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 7 y 8 ── sin_abrir: quedan 8 días (nada) · abierta: 10 (nada) · fuera: 1 (aviso y correo, a a1)
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; hoy date := (now() at time zone 'Europe/Madrid')::date; v uuid := (select ref from not1 where k = 'fuera');
  w uuid := (select ref from not1 where k = 'abierta'); x public.conta_crm_aviso; n int; v_admins int; v_txt text;
begin
  delete from public.conta_crm_aviso where account_id = a; delete from public.conta_crm_correo_cola where account_id = a;
  insert into public.conta_crm_correo_ajuste (account_id, vencida_inmediata) values (a, true) on conflict (account_id) do update set vencida_inmediata = true;
  perform public.conta_cyn_avisar_plazos(); perform public.conta_cyn_avisar_plazos();
  select count(*) into n from public.conta_crm_aviso where account_id = a and url like '/conta/despacho/notificaciones?n=%';
  select * into x from public.conta_crm_aviso where account_id = a and url = '/conta/despacho/notificaciones?n=' || v;
  if n <> 1 or x.user_id <> 'c01a0000-0000-4000-8000-0000000000a1' or x.texto not like 'Mañana acaba el plazo para contestar.%' then raise exception 'PRUEBA NOT1 · 7a: % %', n, to_jsonb(x); end if;
  select count(*), min(asunto || texto) into n, v_txt from public.conta_crm_correo_cola where account_id = a;
  if n <> 1 or v_txt like '%Cliente Inventado%' then raise exception 'PRUEBA NOT1 · 7b: % correos: %', n, v_txt; end if;

  update public.conta_cyn_notificacion set plazo_hasta = hoy + 4 where id = w;
  perform public.conta_cyn_avisar_plazos();
  if (select count(*) from public.conta_crm_aviso where url like '%' || w and texto like 'Quedan 4 días del plazo para contestar.%') <> 1 then raise exception 'PRUEBA NOT1 · 7c'; end if;
  update public.conta_cyn_notificacion set plazo_hasta = hoy + 2 where id = w;
  perform public.conta_cyn_avisar_plazos();
  update public.conta_cyn_notificacion set plazo_hasta = hoy - 1, abierta_at = now() - interval '3 days' where id = w;
  perform public.conta_cyn_avisar_plazos(); perform public.conta_cyn_avisar_plazos();
  if (select count(*) from public.conta_crm_aviso where url like '%' || w) <> 3 or (select count(*) from public.conta_crm_aviso where url like '%' || w and texto like 'Venció%') <> 1 then raise exception 'PRUEBA NOT1 · 7d'; end if;

  delete from public.conta_crm_aviso where account_id = a;
  update public.conta_cyn_notificacion set estado = 'archivada' where id = v;
  update public.conta_cyn_ajuste set responsable_id = null where account_id = a;
  update public.conta_cyn_notificacion set responsable_id = null, abrir_hasta = now() where id = (select ref from not1 where k = 'sin_abrir');
  delete from public.conta_cyn_notificacion_aviso;
  update public.conta_cyn_notificacion set estado = 'archivada' where id = w;
  perform public.conta_cyn_avisar_plazos();
  select count(*) into v_admins from public.user_profiles where account_id = a and role = 'admin' and active and suspended_at is null;
  select count(distinct user_id) into n from public.conta_crm_aviso where account_id = a and texto like '%Hoy acaba el plazo para abrirla.%';
  if n = 0 or n < v_admins or exists (select 1 from public.conta_crm_aviso where account_id = a and (url like '%' || v or url like '%' || w)) then raise exception 'PRUEBA NOT1 · 7e: % de %', n, v_admins; end if;

  update public.conta_cyn_notificacion set puesta_at = now() - interval '200 days' where id in (v, w);
  update public.conta_cyn_notificacion set puesta_at = now() - interval '200 days' where id = (select ref from not1 where k = 'sin_abrir');
  if (public.conta_cyn_buzon(a) ->> 'anteriores')::int <> 2 or jsonb_array_length(public.conta_cyn_buzon(a) -> 'filas') <> 1
     or (public.conta_cyn_buzon(a, true) ->> 'anteriores')::int <> 0 or jsonb_array_length(public.conta_cyn_buzon(a, true) -> 'filas') <> 3 then raise exception 'PRUEBA NOT1 · 8: %', public.conta_cyn_buzon(a); end if;
end $$;
select 'PRUEBA NOT1: bien' as resultado;
rollback;
