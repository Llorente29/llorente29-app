-- supabase/staging/sql/20261225_ren16_visto_bueno_prueba.sql
--
-- SOLO STAGING. Prueba de las 20261225T1800, T1805 (REN16) y T1810 (REN17). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. quien no lleva Renta no enseña nada ni lo ve; sin precio, o con otro del que se tenía delante, no se enseña;
--    2. el cliente lo ve por su enlace, cuenta una duda y avisa una vez; enseñar otra cosa deja sin valer la de antes;
--    3. al aprobar queda el día, el precio se queda fijo aunque cambie la tabla, y no se aprueba dos veces; en la ficha no va ninguna cifra;
--    4. una renta enseñada no se quita; una cerrada no se enseña;
--    5. los recordatorios nacen apagados y apagados no mandan nada; los enciende solo un administrador, con correo conectado y sabiendo a cuántos;
--    6. salen a quien toca, una vez cada uno, en laborable y con su enlace; ni a quien ha contestado, tiene una duda o está en «no recordar»; y la vuelta atrás.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  ella text; el text; p uuid[]; d uuid[]; g uuid[]; e uuid; v uuid; v2 uuid; j jsonb; n integer; r record; t text; emb uuid; m record; lunes timestamptz; s_ped uuid; s_apr uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REN16: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text; el := jsonb_build_object('sub', otro, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  delete from public.conta_crm_rol where account_id = c and user_id = otro;
  insert into public.conta_crm_rol (account_id, user_id, rol) values (c, otro, 'empleado');
  delete from public.conta_crm_persona_area where account_id = c and area = 'renta';
  -- Solo cuentan las de esta prueba.
  delete from public.conta_renta_tarifa where account_id = c; delete from public.conta_renta_enlace where account_id = c; delete from public.conta_crm_canal_buzon where account_id = c;
  with x as (insert into public.party (account_id, name, tax_id, source) select c, 'Persona Inventada Visto ' || i, '0000000' || (i - 1) || substr('TRWAG', i, 1), 'manual' from generate_series(1, 5) i returning id, name) select array_agg(id order by name) into p from x;
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_renta_abrir(c, 2026, p);
  select array_agg(x.id order by array_position(p, x.titular_party_id)), array_agg(x.crm_registro_id order by array_position(p, x.titular_party_id)) into d, g from public.conta_renta_declaracion x where x.titular_party_id = any (p) and x.ejercicio = 2026;
  perform public.conta_renta_responsable(d[1], otro);

  -- 1
  perform set_config('request.jwt.claims', el, true);
  begin perform public.conta_renta_visto_poner(d[1], -10000, 5500); raise exception 'PRUEBA REN16 · 1: la enseña quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_vistos(c, 2026); raise exception 'PRUEBA REN16 · 1: lo ve quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  begin perform public.conta_renta_visto_retirar(d[1]); raise exception 'PRUEBA REN16 · 1: la retira quien no lleva Renta.'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', ella, true);
  begin perform public.conta_renta_visto_poner(d[1], null, 5500); raise exception 'PRUEBA REN16 · 1: sin resultado.'; exception when invalid_parameter_value then null; end;
  begin perform public.conta_renta_visto_poner(d[1], -10000, 5400); raise exception 'PRUEBA REN16 · 1: con otro precio.'; exception when serialization_failure then null; end;
  update public.conta_renta_persona set datos = datos || '{"ingresos": {"aparte": "Renta de otro país"}}' where declaracion_id = d[2] and papel = 'declarante';
  begin perform public.conta_renta_visto_poner(d[2], 0, 0); raise exception 'PRUEBA REN16 · 1: sin precio.'; exception when invalid_parameter_value then null; end;
  update public.conta_renta_persona set datos = datos - 'ingresos' where declaracion_id = d[2];
  select x.total_cents into n from public.conta_renta_precios(c, 2026, d[1]) x;
  v := public.conta_renta_visto_poner(d[1], -31240, n, '  Te devuelven por la hipoteca.  ');

  -- 2
  t := public.conta_renta_enlace_crear(d[1]) ->> 'token';
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  e := (public.conta_renta_enlace_entrar(t, '000T') ->> 'enlace')::uuid;
  j := public.conta_renta_enlace_visto(e);
  if j ->> 'id' <> v::text or j ->> 'resultado_cents' <> '-31240' or j ->> 'precio_cents' <> n::text or j ->> 'nota' <> 'Te devuelven por la hipoteca.' then raise exception 'PRUEBA REN16 · 2: ve %', j; end if;
  perform public.conta_renta_enlace_contestar(e, v, '¿Está puesta mi hija?');
  perform public.conta_renta_enlace_contestar(e, v, '¿Está puesta mi hija? Nació en junio.');
  select count(*) into n from public.conta_crm_aviso a where a.registro_id = g[1] and a.user_id = otro and a.texto like '%tiene una duda antes de aprobar%';
  if n <> 1 then raise exception 'PRUEBA REN16 · 2: % avisos de la duda.', n; end if;
  perform set_config('request.jwt.claims', ella, true);
  select * into r from public.conta_renta_vistos(c, 2026) x where x.declaracion_id = d[1];
  if r.duda <> '¿Está puesta mi hija? Nació en junio.' or r.visto_at is null or r.aprobado_at is not null then raise exception 'PRUEBA REN16 · 2: el despacho ve %', r; end if;
  v2 := public.conta_renta_visto_poner(d[1], -45000, r.precio_cents);
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  begin perform public.conta_renta_enlace_contestar(e, v); raise exception 'PRUEBA REN16 · 2: aprueba la de antes.'; exception when invalid_parameter_value then null; end;

  -- 3
  j := public.conta_renta_enlace_contestar(e, v2);
  if j ->> 'aprobado_at' is null then raise exception 'PRUEBA REN16 · 3: no queda aprobada.'; end if;
  perform public.conta_renta_enlace_contestar(e, v2); perform public.conta_renta_enlace_contestar(e, v2, 'Me lo he pensado');
  if exists (select 1 from public.conta_renta_visto x where x.id = v2 and x.duda is not null) then raise exception 'PRUEBA REN16 · 3: aprobada, se apunta una duda.'; end if;
  select count(*) into n from public.conta_crm_actividad a where a.registro_id = g[1] and a.origen = 'renta' and a.datos ->> 'texto' = 'El cliente ha aprobado su renta y el precio.';
  if n <> 1 then raise exception 'PRUEBA REN16 · 3: apuntado % veces.', n; end if;
  if exists (select 1 from public.conta_crm_actividad a where a.registro_id = g[1] and a.datos::text ~ '(450|hija|55)') then raise exception 'PRUEBA REN16 · 3: en la ficha va una cifra o la duda.'; end if;
  perform set_config('request.jwt.claims', ella, true);
  j := public.conta_renta_tarifa(c, 2026);
  perform public.conta_renta_tarifa_guardar(c, 2026, jsonb_set(j, '{precios,sencilla}', '{"reserva": 9900, "despues": 9900}'));
  select x.total_cents, x.fijo_cents, x.motivo into r from public.conta_renta_precios(c, 2026, d[1]) x;
  if r.total_cents <> (select x.precio_cents from public.conta_renta_visto x where x.id = v2) or r.motivo not like 'Aprobado por el cliente el %' then raise exception 'PRUEBA REN16 · 3: el precio aprobado se mueve: %', r; end if;
  if (select x.total_cents from public.conta_renta_precios(c, 2026, d[2]) x) <> 9900 then raise exception 'PRUEBA REN16 · 3: las demás no se mueven.'; end if;

  -- 4
  n := public.conta_renta_visto_retirar(d[1]);
  if n <> 1 or exists (select 1 from public.conta_renta_vistos(c, 2026) x where x.declaracion_id = d[1]) then raise exception 'PRUEBA REN16 · 4: retirada, sigue.'; end if;
  begin perform public.conta_renta_quitar(c, array[d[1]]); raise exception 'PRUEBA REN16 · 4: se quita.'; exception when invalid_parameter_value then if sqlerrm not like '%ya se le ha enseñado%' then raise; end if; end;
  select x.embudo_id into emb from public.conta_crm_registro x where x.id = g[1];
  perform public.conta_renta_mover(d[5], (select s.id from public.conta_crm_paso s where s.embudo_id = emb and s.clave = 'no_se_hace'));
  begin perform public.conta_renta_visto_poner(d[5], 0, 9900); raise exception 'PRUEBA REN16 · 4: se enseña una cerrada.'; exception when invalid_parameter_value then null; end;
  if public.conta_renta_quitar(c, array[d[5]]) <> 1 then raise exception 'PRUEBA REN16 · 4: una vacía ya no se quita.'; end if;
  if has_function_privilege('authenticated', 'public.conta_renta_enlace_contestar(uuid, uuid, text)', 'execute') or has_function_privilege('anon', 'public.conta_renta_vistos(uuid, integer)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_renta_visto', 'select') or has_function_privilege('authenticated', 'public.conta_renta_recordar_pasada(timestamptz)', 'execute')
     or has_table_privilege('authenticated', 'public.conta_renta_recordar_ajuste', 'update') then raise exception 'PRUEBA REN16 · 4: permisos.'; end if;

  -- 5 · 1: pedida y sin contestar; 2: enseñada; 3: pedida y contestada; 4: enseñada y con una duda.
  select s.id into s_ped from public.conta_crm_paso s where s.embudo_id = emb and s.clave = 'pedidos';
  select s.id into s_apr from public.conta_crm_paso s where s.embudo_id = emb and s.clave = 'aprobar';
  perform public.conta_renta_visto_poner(d[2], 1000, 9900, null); perform public.conta_renta_visto_poner(d[4], 1000, 9900, null);
  for n in 2..4 loop perform public.conta_renta_enlace_crear(d[n]); end loop;
  perform public.conta_renta_mover(d[1], s_ped); perform public.conta_renta_mover(d[3], s_ped); perform public.conta_renta_mover(d[2], s_apr); perform public.conta_renta_mover(d[4], s_apr);
  insert into public.conta_renta_respuesta (declaracion_id, account_id, respuestas, enviado_at) values (d[3], c, '{}', now());
  update public.conta_renta_visto set duda = 'Una', duda_at = now() where declaracion_id = d[4] and retirado_at is null;
  update public.conta_crm_registro set correo = 'cliente' || array_position(g, id) || '.ren17@example.org' where id = any (g[1:4]);
  update public.conta_renta_enlace set caduca_at = now() + interval '90 days' where declaracion_id = any (d);
  -- Un lunes a las 11 de Madrid, con todo pedido hace más de una semana.
  lunes := ((date_trunc('week', now() at time zone 'Europe/Madrid') + interval '21 days 11 hours') at time zone 'Europe/Madrid');
  j := public.conta_renta_recordatorios(c);
  if (j ->> 'encendido')::boolean or jsonb_array_length(j -> 'esperan') <> 2 then raise exception 'PRUEBA REN16 · 5: de fábrica %', j; end if;
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  if public.conta_renta_recordar_pasada(lunes) <> 0 then raise exception 'PRUEBA REN16 · 5: apagados, mandan.'; end if;
  perform set_config('request.jwt.claims', ella, true);
  begin perform public.conta_renta_recordatorios_poner(c, true, 7, 7, 2, 'https://ejemplo.invalid', 0); raise exception 'PRUEBA REN16 · 5: sin correo conectado.'; exception when invalid_parameter_value then null; end;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, conectado_at, compartido) values (c, otro, 'despacho.ren17@example.org', 'conectada', now(), true);
  begin perform public.conta_renta_recordatorios_poner(c, true, 7, 7, 2, 'https://ejemplo.invalid', 5); raise exception 'PRUEBA REN16 · 5: sin saber a cuántos.'; exception when serialization_failure then null; end;
  begin perform public.conta_renta_recordatorios_poner(c, true, 1, 7, 2, 'https://ejemplo.invalid', 0); raise exception 'PRUEBA REN16 · 5: cada día.'; exception when invalid_parameter_value then null; end;
  select x.id into v from public.conta_crm_persona x where x.account_id = c and x.user_id = otro;
  if v is null then insert into public.conta_crm_persona (account_id, nombre, user_id) values (c, 'Persona Inventada', otro) returning id into v; end if;
  insert into public.conta_crm_persona_area (account_id, persona_id, area, papel) values (c, v, 'renta', 'miembro');
  perform set_config('request.jwt.claims', el, true);
  if (public.conta_renta_recordatorios(c) ->> 'puedo_encender')::boolean then raise exception 'PRUEBA REN16 · 5: puede quien no es administrador.'; end if;
  begin perform public.conta_renta_recordatorios_poner(c, true, 7, 7, 2, 'https://ejemplo.invalid', 0); raise exception 'PRUEBA REN16 · 5: los enciende quien no es administrador.'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_renta_recordatorios_poner(c, true, 7, 7, 2, 'https://ejemplo.invalid', 0);

  update public.conta_crm_registro set paso_desde = now() - interval '4 days' where id = g[1]; update public.conta_renta_enlace set creado_at = now() - interval '4 days' where declaracion_id = d[1];
  if public.conta_renta_recordatorios_cuantos(c, 3, 7, 2) <> 1 or public.conta_renta_recordatorios_cuantos(c, 7, 7, 2) <> 0 then raise exception 'PRUEBA REN16 · 5: a cuántos.'; end if;

  -- 6
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  if public.conta_renta_recordar_pasada(lunes - interval '1 day') <> 0 or public.conta_renta_recordar_pasada(lunes - interval '3 hours') <> 0 then raise exception 'PRUEBA REN16 · 6: en domingo o de madrugada.'; end if;
  if public.conta_renta_recordar_pasada(lunes) <> 2 or public.conta_renta_recordar_pasada(lunes) <> 0 then raise exception 'PRUEBA REN16 · 6: no salen dos, o se repiten: %', (select jsonb_agg(to_jsonb(x)) from public.conta_renta_recordatorio x); end if;
  select x.asunto, x.texto, x.origen, x.estado, k.contacto into m from public.conta_renta_recordatorio h join public.conta_crm_canal_mensaje x on x.id = h.mensaje_id join public.conta_crm_canal_conversacion k on k.id = x.conversacion_id where h.declaracion_id = d[1];
  if m.contacto <> 'cliente1.ren17@example.org' or m.asunto not like '%nos falta tu documentación' or m.origen <> 'envio' or position('https://ejemplo.invalid/mi-renta.html#' || t in m.texto) = 0 then raise exception 'PRUEBA REN16 · 6: el correo %', m; end if;
  if m.texto ~ '(99 €|Persona Inventada|0000000)' then raise exception 'PRUEBA REN16 · 6: el correo lleva un dato suyo.'; end if;
  if not exists (select 1 from public.conta_renta_recordatorio h join public.conta_crm_canal_mensaje x on x.id = h.mensaje_id where h.declaracion_id = d[2] and h.que = 'visto' and x.asunto like '%falta tu visto bueno') then raise exception 'PRUEBA REN16 · 6: el del visto bueno.'; end if;
  -- El segundo, a la semana; a la 1 ya no se le recuerda; y no hay tercero.
  perform set_config('request.jwt.claims', ella, true); perform public.conta_renta_recordar_poner(d[1], false);
  if jsonb_array_length(public.conta_renta_recordatorios(c) -> 'no_recordar') <> 1 or jsonb_array_length(public.conta_renta_recordatorios(c) -> 'hechos') <> 2 then raise exception 'PRUEBA REN16 · 6: la pantalla.'; end if;
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  if public.conta_renta_recordar_pasada(lunes + interval '4 days') <> 0 or public.conta_renta_recordar_pasada(lunes + interval '7 days') <> 1 then raise exception 'PRUEBA REN16 · 6: el segundo.'; end if;
  if public.conta_renta_recordar_pasada(lunes + interval '21 days') <> 0 then raise exception 'PRUEBA REN16 · 6: un tercero.'; end if;
  perform set_config('request.jwt.claims', ella, true);
  perform public.conta_renta_recordar_poner(d[1], true); perform public.conta_renta_recordatorios_poner(c, false, 7, 7, 2, 'https://ejemplo.invalid');
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  if public.conta_renta_recordar_pasada(lunes + interval '14 days') <> 0 then raise exception 'PRUEBA REN16 · 6: apagados otra vez, mandan.'; end if;
  raise notice 'PRUEBA REN16 y REN17: todo bien.';
end $$;

-- La vuelta atrás, sin lo guardado (con ello se niega: se mira en sus ficheros).
delete from public.conta_renta_recordatorio; delete from public.conta_renta_visto;
\i supabase/vuelta-atras/20261225T1810_c47bxi_ren17_recordatorios.down.sql
\i supabase/vuelta-atras/20261225T1805_c47bxi_ren16_no_se_quita_lo_ensenado.down.sql
\i supabase/vuelta-atras/20261225T1800_c47bxi_ren16_visto_bueno.down.sql
do $$ begin
  if to_regclass('public.conta_renta_visto') is not null or to_regclass('public.conta_renta_recordar_ajuste') is not null or to_regprocedure('public.conta_renta_recordar_pasada(timestamptz)') is not null
     or pg_get_functiondef('public.conta_renta_quitar(uuid,uuid[])'::regprocedure) like '%conta_renta_visto%' then raise exception 'PRUEBA REN16 · 7: la vuelta atrás deja algo.'; end if;
end $$;
rollback;
