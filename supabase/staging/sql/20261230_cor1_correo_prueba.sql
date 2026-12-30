-- supabase/staging/sql/20261230_cor1_correo_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de COR1 (20261230T2110_4ujgub_cor1_correo), en ROLLBACK. Todo inventado.
-- Nombra lo que cambia: public._conta_cyn_estado_ver(text, timestamptz, text), public.conta_cyn_buzon(uuid, boolean),
-- public.conta_cyn_poner_plazo(uuid, date, text, date), public._conta_cyn_avisar_a(uuid, uuid, uuid, text, text) y public._conta_crm_avisar(uuid, uuid, text, text, uuid, uuid).
--   1 · Solo contacto@, compartido y conectado, y solo si está encendido. Lo enciende la administradora; una empleada, no.
--   2 · Entra «por revisar», con su cliente por NIF o por nombre, su documento y el plazo propuesto. El mismo documento, o el mismo acto en otro PDF, una vez.
--   3 · La que alguien manda a contacto@ sin ser de un cliente no entra. La reenviada sin cliente, sí, y lo dice.
--   4 · CALLADA: ni al entrar, ni al asignarla, ni al ponerle el plazo, ni antes de vencer, ni su tarea al pasarse. Una apuntada a mano sigue avisando.
--   6 · La vuelta atrás no se lleva lo recogido.
--   5 · Un correo que falla se mira tres veces. Una persona no apunta ni lee las tablas; B no ve nada de A.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA COR1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_cyn_correo_despertar()') is null then raise exception 'PRUEBA COR1 · 0: falta la 2110 delante.'; end if;
end $$;
delete from public.conta_cyn_notificacion where account_id in ('c01a0000-0000-4000-8000-00000000000a', 'c01b0000-0000-4000-8000-00000000000b');
delete from public.conta_crm_canal_buzon where account_id = 'c01a0000-0000-4000-8000-00000000000a' and compartido;

create temporary table cor1 (k text primary key, id uuid, t text) on commit drop;
grant all on cor1 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; k text; p uuid; v_nif text;
begin
  foreach k in array array['uno', 'dos'] loop
    v_nif := public.party_nif('B' || lpad((floor(random() * 99999999))::int::text, 8, '0'));
    insert into public.party (account_id, name, tax_id, source) values (a, 'Correo Inventado ' || k || ' SL', v_nif, 'manual') returning id into p;
    insert into public.conta_gestoria_cliente (account_id, party_id) values (a, p);
    insert into cor1 values (k, p, v_nif);
  end loop;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, compartido) values (a, 'c01a0000-0000-4000-8000-0000000000a1', 'otro@inventado.test', 'conectada', true);
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, compartido) values (a, 'c01a0000-0000-4000-8000-0000000000a1', 'contacto@inventado.test', 'conectada', true) returning id into p;
  insert into cor1 values ('buzon', p, null);
  update public.conta_cyn_ajuste set responsable_id = null where account_id = a;
end $$;
create temporary table cor1_antes on commit drop as
  select (select count(*) from public.conta_crm_aviso) avisos, (select count(*) from public.conta_crm_alta_pendiente) altas, (select count(*) from public.conta_crm_correo_cola) correos;

-- ── 1 y 5 · Encender ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a6", "role": "authenticated"}', true);
do $$ begin
  begin perform public.conta_cyn_correo_encender('c01a0000-0000-4000-8000-00000000000a', true); raise exception 'PRUEBA COR1 · 1a: la enciende una empleada';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e jsonb;
begin
  if public.conta_cyn_correo_estado(a) ->> 'activa' <> 'false' then raise exception 'PRUEBA COR1 · 1b: encendida sin que nadie la encienda'; end if;
  perform public.conta_cyn_correo_encender(a, true);
  e := public.conta_cyn_correo_estado(a);
  if e ->> 'activa' <> 'true' or e ->> 'conectado' <> 'true' or e ->> 'puede' <> 'true' then raise exception 'PRUEBA COR1 · 1c: no dice que está encendida: %', e; end if;
  begin perform public.conta_cyn_correo_estado('c01b0000-0000-4000-8000-00000000000b'); raise exception 'PRUEBA COR1 · 5a: A ve cómo va la de B';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_cyn_correo_apuntar(a, (select id from cor1 where k = 'buzon'), 'h', '{}', '[]'); raise exception 'PRUEBA COR1 · 5b: una persona apunta';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.conta_cyn_correo_mirado; raise exception 'PRUEBA COR1 · 5c: una persona lee la tabla';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);

-- ── 1, 2, 3 y 5 · Como el servidor ──
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; b uuid := (select id from cor1 where k = 'buzon'); uno record; r jsonb; n record; v date := (now() at time zone 'Europe/Madrid')::date - 2; d jsonb;
begin
  select * into uno from cor1 where k = 'uno';
  if (select array_agg(buzon_id) from public.conta_cyn_correo_toca() where account_id = a) is distinct from array[b] then raise exception 'PRUEBA COR1 · 1d: no toca solo contacto@'; end if;
  d := jsonb_build_object('organismo', 'Agencia Tributaria', 'tipo', 'requerimiento', 'asunto', 'Requerimiento inventado', 'referencia', 'INV-1', 'nif', uno.t, 'nombre', 'Otro nombre',
    'notificada', v, 'hasta', v + 14, 'plazo', '10 días hábiles', 'resumen', 'Piden facturas.', 'correo_asunto', 'Asunto inventado', 'correo_at', now(), 'leido', true, 'recibido', false);
  r := public.conta_cyn_correo_apuntar(a, b, 'h1', d, jsonb_build_array(jsonb_build_object('ruta', a || '/correo/h1/1-a.pdf', 'nombre', 'a.pdf', 'tipo_mime', 'application/pdf', 'bytes', 10)));
  if r ->> 'resultado' <> 'traida' or r ->> 'con_cliente' <> 'true' then raise exception 'PRUEBA COR1 · 2a: %', r; end if;
  select * into n from public.conta_cyn_notificacion where id = (r ->> 'notificacion_id')::uuid;
  if n.party_id <> uno.id or n.estado <> 'sin_abrir' or public._conta_cyn_estado_ver(n.estado, n.abrir_hasta, n.origen) <> 'por_revisar' or n.tipo <> 'requerimiento'
     or n.propuesta <> jsonb_build_object('abierta', v, 'hasta', v + 14, 'plazo', '10 días hábiles') or n.plazo_hasta is not null then raise exception 'PRUEBA COR1 · 2b: mal apuntada: %', to_jsonb(n); end if;
  if (select count(*) from public.conta_crm_archivo where objeto = 'notificacion' and objeto_id = n.id) <> 1 then raise exception 'PRUEBA COR1 · 2c: sin su documento'; end if;
  insert into cor1 values ('n1', n.id, null);
  if public.conta_cyn_correo_apuntar(a, b, 'h1', d, '[]') ->> 'resultado' <> 'repetida' then raise exception 'PRUEBA COR1 · 2d: el mismo documento, dos veces'; end if;
  if public.conta_cyn_correo_apuntar(a, b, 'h2', d, '[]') ->> 'resultado' <> 'repetida' then raise exception 'PRUEBA COR1 · 2e: el mismo acto, dos veces'; end if;
  r := public.conta_cyn_correo_apuntar(a, b, 'h3', d || jsonb_build_object('referencia', 'INV-2', 'nif', null, 'nombre', 'INVENTADO DOS CORREO'), '[]');
  if (select party_id from public.conta_cyn_notificacion where id = (r ->> 'notificacion_id')::uuid) is distinct from (select id from cor1 where k = 'dos') then raise exception 'PRUEBA COR1 · 2f: no lo encuentra por su nombre'; end if;
  r := public.conta_cyn_correo_apuntar(a, b, 'h4', '{"asunto": "Sin cliente inventada", "leido": false}', '[]');
  if r ->> 'resultado' <> 'traida' or r ->> 'con_cliente' <> 'false' or not exists (select 1 from public.conta_cyn_notificacion where id = (r ->> 'notificacion_id')::uuid and detalle ~ 'no ha podido leer') then
    raise exception 'PRUEBA COR1 · 3a: %', r; end if;
  if public.conta_cyn_correo_apuntar(a, b, 'h5', '{"asunto": "De fuera", "recibido": true}', '[]') ->> 'resultado' <> 'no_es' then raise exception 'PRUEBA COR1 · 3b: entra una de fuera sin cliente'; end if;
  begin perform public.conta_cyn_correo_apuntar('c01b0000-0000-4000-8000-00000000000b', b, 'h6', d, '[]'); raise exception 'PRUEBA COR1 · 5d: apunta en B desde el buzón de A';
  exception when insufficient_privilege then null; end;

  if public.conta_cyn_correo_mirado(b, 'm1', 'error', 'Asunto', now()) <> 1 or public.conta_cyn_correo_mirado(b, 'm1', 'error', 'Asunto', now()) <> 2 or public.conta_cyn_correo_mirados(b, array['m1', 'm2']) <> '{}' then
    raise exception 'PRUEBA COR1 · 5e: deja de mirarlo antes de tiempo'; end if;
  perform public.conta_cyn_correo_mirado(b, 'm1', 'error', 'Asunto', now()); perform public.conta_cyn_correo_mirado(b, 'm2', 'no_es', 'No se guarda', now());
  if public.conta_cyn_correo_mirados(b, array['m1', 'm2', 'm3']) @> array['m1', 'm2'] is not true or exists (select 1 from public.conta_cyn_correo_mirado where gmail_id = 'm2' and asunto is not null) then
    raise exception 'PRUEBA COR1 · 5f: lo mirado no se recuerda bien'; end if;
  perform public.conta_cyn_correo_pasada(b, null);
end $$;

-- ── 4 · Callada, por sus caminos y como la administradora. Cada llamada de verdad es su transacción: aquí se quita el silencio antes de cada una. ──
set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
select set_config('conta_crm.sin_avisos', '', true), set_config('conta_cyn.callada', '', true);
select public.conta_cyn_asignar((select id from cor1 where k = 'n1'), null, 'c01a0000-0000-4000-8000-0000000000a6');
select set_config('conta_crm.sin_avisos', '', true), set_config('conta_cyn.callada', '', true);
select public.conta_cyn_poner_plazo((select id from cor1 where k = 'n1'), (now() at time zone 'Europe/Madrid')::date + 1, 'leido', (now() at time zone 'Europe/Madrid')::date - 2);
do $$ begin
  if not exists (select 1 from jsonb_array_elements(public.conta_cyn_buzon('c01a0000-0000-4000-8000-00000000000a') -> 'filas') f where f ->> 'id' = (select id::text from cor1 where k = 'n1') and f ->> 'estado' = 'abierta' and f ? 'propuesta' and f ->> 'tarea_id' is not null) then
    raise exception 'PRUEBA COR1 · 2g: el buzón no la enseña con su tarea y lo propuesto'; end if;
  if (public.conta_cyn_correo_estado('c01a0000-0000-4000-8000-00000000000a') ->> 'traidas')::int <> 3 or jsonb_array_length(public.conta_cyn_correo_estado('c01a0000-0000-4000-8000-00000000000a') -> 'sin_leer') <> 1 then
    raise exception 'PRUEBA COR1 · 1e: la pantalla no cuenta lo recogido'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', true), set_config('conta_crm.sin_avisos', '', true), set_config('conta_cyn.callada', '', true);
do $$
declare v_tarea uuid := (select tarea_id from public.conta_cyn_notificacion where id = (select id from cor1 where k = 'n1')); x record;
begin
  perform public.conta_cyn_avisar_plazos();
  if exists (select 1 from public.conta_crm_aviso where url like '/conta/despacho/notificaciones%' and split_part(url, 'n=', 2) in (select id::text from public.conta_cyn_notificacion where origen = 'correo')) then raise exception 'PRUEBA COR1 · 4a: avisa antes de vencer'; end if;
  -- Solo en Sumied (la columna llegó con la 20261226T1200; en una base sin ella no hay copia que hacer).
  if to_jsonb((select t from public.conta_crm_tarea t where t.id = v_tarea)) ->> 'solo_sumied' = 'false' then raise exception 'PRUEBA COR1 · 4e: su tarea se copiaría a Bitrix24'; end if;
  if (select vencida_avisada_at from public.conta_crm_tarea where id = v_tarea) is null then raise exception 'PRUEBA COR1 · 4b: su tarea avisaría al pasarse'; end if;
  select a.avisos = (select count(*) from public.conta_crm_aviso) avisos, a.altas = (select count(*) from public.conta_crm_alta_pendiente) altas, a.correos = (select count(*) from public.conta_crm_correo_cola) correos into x from cor1_antes a;
  if not (x.avisos and x.altas and x.correos) then raise exception 'PRUEBA COR1 · 4c: algo ha avisado: %', to_jsonb(x); end if;
  -- La misma, apuntada a mano, sí avisa: lo demás del buzón no ha cambiado.
  insert into public.conta_cyn_notificacion (account_id, party_id, organismo, via, asunto, puesta_at, abrir_hasta, responsable_id, origen)
  values ('c01a0000-0000-4000-8000-00000000000a', (select id from cor1 where k = 'uno'), 'Agencia Tributaria', 'otra', 'A mano inventada', now() - interval '9 days', now() + interval '1 day', 'c01a0000-0000-4000-8000-0000000000a6', 'manual');
  perform public._conta_crm_avisar('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a6', 'Otra cosa', 'tarea', v_tarea);
  if public.conta_cyn_avisar_plazos() < 1 or (select count(*) from public.conta_crm_aviso where texto = 'Otra cosa') <> 1 or (select count(*) from public.conta_crm_alta_pendiente) <= (select altas from cor1_antes) then raise exception 'PRUEBA COR1 · 4d: la apuntada a mano ya no avisa'; end if;
end $$;

-- ── 6 · La vuelta atrás, con lo recogido dentro: se queda en el buzón y vuelve a verse ──
\i supabase/vuelta-atras/20261230T2110_4ujgub_cor1_correo.down.sql
do $$ begin
  if to_regclass('public.conta_cyn_correo') is not null or to_regprocedure('public.conta_cyn_correo_despertar()') is not null then raise exception 'PRUEBA COR1 · 6a: quedan cosas tras la vuelta atrás'; end if;
  if (select count(*) from public.conta_cyn_notificacion where account_id = 'c01a0000-0000-4000-8000-00000000000a' and origen = 'correo') <> 3 then raise exception 'PRUEBA COR1 · 6b: la vuelta atrás se lleva lo recogido'; end if;
end $$;
select 'PRUEBA COR1: bien' resultado;
rollback;
