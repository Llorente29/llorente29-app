-- supabase/staging/sql/20261217_crmrep_reparto_responsables_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de CRMREP (20261217T2230_crmrep_reparto_responsables), que el ensayo pone
-- delante en la misma sesión, después de FD10 (1530) y TAUTO (1945). Todo en una transacción con ROLLBACK. Nombra lo que
-- añade: public._conta_crm_responsable_tarea(uuid, uuid, text, uuid), public._conta_crm_tarea_absorber(uuid, uuid),
-- public.conta_crm_reparto_recalcular(uuid), public.conta_crm_reparto_aceptar_todas(uuid),
-- public.conta_crm_reparto_unir_hilos(uuid), public.conta_crm_reparto_diagnostico(uuid) y las que cambia en caliente:
-- public.conta_crm_canal_avisar(interval) y public.conta_crm_bitrix_usuarios(uuid, jsonb).
--
-- Cuenta A de la semilla C01 (administradora a1, encargada a6, empleada a7) y la B (b1). Datos inventados.
--   1 · Respaldo: un cliente sin responsable con la conversación llevada por a7 en la Bandeja → la automática va a a7.
--   2 · Una tarea por hilo: con una «Contestar a…» abierta, la automática la absorbe: CANCELADA (no hecha), con la nota
--       «Unida a «…»», y la automática hereda su responsable. canal_avisar no crea otra para esa conversación.
--   3 · Plazo pasado: la automática del 390 de 2025 dice en el detalle que venció.
--   4 · Recalcular: la unión a mano de Equipo (persona con bitrix_id y usuario) empareja el usuario de Bitrix24 y pone el
--       responsable a la ficha copiada; una pasada de la copia (conta_crm_bitrix_usuarios) ya no lo pisa.
--   5 · Aceptar todas: la propuesta con usuario activo pasa a vigente (no pisa otra vigente) y la tarea abierta sin
--       responsable de ese cliente se asigna. La frase lleva las cifras.
--   6 · Barrido: un par antiguo (automática anterior a su «Contestar a…») se une; el segundo barrido no encuentra nada.
--   7 · Diagnóstico: cuenta lo de A (fichas sin casar con su nombre de Bitrix24, tareas sin responsable).
--   8 · Seguridad: la empleada a7 no ve el diagnóstico ni recalcula; la B no toca nada de la A; las tareas de la B no se
--       absorben ni reasignan desde la A.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRMREP: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_reparto_diagnostico(uuid)') is null then raise exception 'PRUEBA CRMREP · 0: falta la 2230 delante.'; end if;
end $$;

create temporary table crmrep (k text primary key, ref uuid) on commit drop;
grant all on crmrep to authenticated, anon;

-- La tarea que propondría la IA (TAUTO valida la forma).
create or replace function pg_temp.tarea(p_titulo text, p_plazo jsonb default null) returns jsonb language sql as $$
  select jsonb_build_object('motivo', case when p_plazo is null then 'peticion' else 'plazo' end, 'area', 'fiscal',
    'titulo', p_titulo, 'detalle', '', 'cita', 'Texto inventado de la prueba.', 'plazo', p_plazo, 'fecha_cliente', null)
$$;

-- ── 1 · Respaldo: la persona de la conversación ─────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
  p uuid; c uuid; m uuid; r jsonb; t record;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Prueba Reparto SL', public.party_nif('B00000031'), 'manual') returning id into p;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, estado, cliente_party_id, responsable)
    values (a, 'correo', 'reparto.uno@ejemplo.test', 'Reparto Uno', 'sin_contestar', p, a7) returning id into c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
    values (a, c, 'entrada', 'Necesito un certificado.', 'hilo-rep-1', 'recibido', now()) returning id into m;
  insert into crmrep values ('p', p), ('c1', c);
  r := public.conta_crm_tarea_automatica(a, m, pg_temp.tarea('Preparar el certificado'));
  if r ->> 'resultado' <> 'creada' then raise exception 'PRUEBA CRMREP · 1a: la automática se crea. Sale %', r; end if;
  select * into t from public.conta_crm_tarea where id = (r ->> 'tarea_id')::uuid;
  if t.responsable_id is distinct from a7 then raise exception 'PRUEBA CRMREP · 1b: sin responsable del cliente, va a quien lleva la conversación (a7). Sale %', t.responsable_id; end if;
  if t.detalle not like '%conversación en la Bandeja%' or t.detalle like '%Sin responsable%' then raise exception 'PRUEBA CRMREP · 1c: lo dice en el detalle. Sale %', t.detalle; end if;
end $$;

-- ── 2 · Una tarea por hilo ─────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  p uuid := (select ref from crmrep where k = 'p'); c uuid; m uuid; ct uuid; r jsonb; t record; o uuid; n int;
begin
  insert into public.conta_crm_objeto (account_id, clave, nombre, nombre_plural) values (a, 'crmrep_prueba', 'Ficha reparto', 'Fichas reparto') returning id into o;
  insert into crmrep values ('o', o);
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, party_id) values (a, o, 'Ficha del cliente reparto', p) returning id into ct;
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, estado, cliente_party_id, registro_id)
    values (a, 'correo', 'reparto.dos@ejemplo.test', 'Reparto Dos', 'sin_contestar', p, ct) returning id into c;
  insert into crmrep values ('c2', c);
  -- La «Contestar a…» de la racha, como la deja canal_avisar.
  insert into public.conta_crm_tarea (account_id, registro_id, titulo, detalle, vence_at, responsable_id)
    values (a, ct, 'Contestar a Reparto Dos (correo)', 'Lleva más de 2 h sin contestar en la bandeja del CRM.', now(), a6) returning id into ct;
  update public.conta_crm_canal_conversacion set avisada_at = now(), aviso_tarea_id = ct where id = c;
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
    values (a, c, 'entrada', 'Os mando la factura que falta.', 'hilo-rep-2', 'recibido', now()) returning id into m;
  r := public.conta_crm_tarea_automatica(a, m, pg_temp.tarea('Registrar la factura que falta'));
  select * into t from public.conta_crm_tarea where id = ct;
  if t.estado <> 'cancelada' or t.hecha_at is not null or t.archivado_at is null then
    raise exception 'PRUEBA CRMREP · 2a: la «Contestar a…» queda cancelada, NO hecha. Sale % / %', t.estado, t.hecha_at;
  end if;
  if t.detalle not like '%Unida a «Registrar la factura que falta»%' then raise exception 'PRUEBA CRMREP · 2b: con la nota. Sale %', t.detalle; end if;
  select * into t from public.conta_crm_tarea where id = (r ->> 'tarea_id')::uuid;
  if t.responsable_id is distinct from a6 or t.archivado_at is not null then
    raise exception 'PRUEBA CRMREP · 2c: la automática sigue abierta y hereda a6. Sale %', t.responsable_id;
  end if;
  if (select aviso_tarea_id from public.conta_crm_canal_conversacion where id = c) is not null then
    raise exception 'PRUEBA CRMREP · 2d: la conversación suelta el aviso (contestar no cierra la automática)';
  end if;
  -- canal_avisar con la conversación lista para avisar otra vez: no crea «Contestar a…» (hay automática abierta).
  update public.conta_crm_canal_conversacion set avisada_at = null, ultima_entrada_at = now() - interval '3 hours' where id = c;
  perform public.conta_crm_canal_avisar(interval '2 hours');
  select count(*) into n from public.conta_crm_tarea where account_id = a and titulo = 'Contestar a Reparto Dos (correo)' and archivado_at is null;
  if n <> 0 then raise exception 'PRUEBA CRMREP · 2e: con automática abierta no se crea otra «Contestar a…». Salen %', n; end if;
  if (select avisada_at from public.conta_crm_canal_conversacion where id = c) is null then
    raise exception 'PRUEBA CRMREP · 2f: queda avisada (no se repite cada minuto)';
  end if;
  insert into crmrep values ('auto2', (r ->> 'tarea_id')::uuid);
end $$;

-- ── 3 · Plazo AEAT ya pasado ───────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid := (select ref from crmrep where k = 'c1'); m uuid; r jsonb; d text;
begin
  insert into public.conta_crm_canal_mensaje (account_id, conversacion_id, direccion, texto, hilo, estado, momento_at)
    values (a, c, 'entrada', 'El resumen anual del IVA de 2025.', 'hilo-rep-3', 'recibido', now()) returning id into m;
  r := public.conta_crm_tarea_automatica(a, m, pg_temp.tarea('Presentar el 390 de 2025',
         jsonb_build_object('modelo', '390', 'cadencia', 'annual', 'ejercicio', 2025, 'periodo', '0A')));
  select detalle into d from public.conta_crm_tarea where id = (r ->> 'tarea_id')::uuid;
  if d not like '%El plazo del 390 de 2025 venció el 30/01/2026.%' then raise exception 'PRUEBA CRMREP · 3: el plazo pasado se dice. Sale %', d; end if;
end $$;

-- ── 4 · Recalcular: la unión a mano manda sobre el correo ─────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7';
  o uuid := (select ref from crmrep where k = 'o'); g uuid; r jsonb;
begin
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, correo, activo, tipo)
    values (a, '9001', 'Persona Inventada Bitrix', 'persona.inventada@bitrix.test', true, 'employee'),
           (a, '9002', 'Otra Inventada Bitrix', 'otra.inventada@bitrix.test', true, 'employee');
  insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, huella)
    values (a, 'company', '7001', '{"titulo": "Empresa inventada", "responsable": "9001"}', 'h1'),
           (a, 'company', '7002', '{"titulo": "Empresa inventada dos", "responsable": "9002"}', 'h2');
  insert into public.conta_crm_registro (account_id, objeto_id, titulo, externo_crm, externo_id)
    values (a, o, 'Empresa inventada', 'bitrix24', 'company:7001') returning id into g;
  insert into crmrep values ('g', g);
  insert into public.conta_crm_persona (account_id, nombre, user_id, bitrix_id) values (a, 'Persona Inventada', a7, '9001');
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  r := public.conta_crm_reparto_recalcular(a);
  perform set_config('request.jwt.claims', '', true);
  if (select user_id from public.conta_crm_bitrix_usuario where account_id = a and bitrix_id = '9001') is distinct from a7 then
    raise exception 'PRUEBA CRMREP · 4a: la unión a mano empareja 9001 con a7. Sale %', r;
  end if;
  if (select responsable_id from public.conta_crm_registro where id = g) is distinct from a7 then
    raise exception 'PRUEBA CRMREP · 4b: la ficha copiada recibe a a7. Sale %', r;
  end if;
  if r ->> 'frase' not like 'Recalculado. %' or (r ->> 'fichas')::int < 1 then raise exception 'PRUEBA CRMREP · 4c: la frase con cifras. Sale %', r; end if;
  -- Una pasada de la copia (solo correo, que no casa) ya no lo pisa.
  perform public.conta_crm_bitrix_usuarios(a, '[{"id": "9001", "nombre": "Persona Inventada Bitrix", "correo": "persona.inventada@bitrix.test", "activo": true}]');
  if (select user_id from public.conta_crm_bitrix_usuario where account_id = a and bitrix_id = '9001') is distinct from a7 then
    raise exception 'PRUEBA CRMREP · 4d: la pasada de la copia respeta la unión a mano';
  end if;
end $$;

-- ── 5 · Aceptar todas y reasignar ──────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; p2 uuid; p3 uuid; t uuid; r jsonb;
begin
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Propuesta SL', public.party_nif('B00000032'), 'manual') returning id into p2;
  insert into public.party (account_id, name, tax_id, source) values (a, 'Cliente Ya Vigente SL', public.party_nif('B00000033'), 'manual') returning id into p3;
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen, bitrix_usuario, bitrix_campo)
    values (a, p2, 'general', a6, 'propuesta', 'bitrix', '9003', 'ASSIGNED_BY_ID'),
           (a, p3, 'general', a7, 'vigente', 'sumied', null, null);
  -- La de p3 no pisa: se mete como propuesta a mano (el índice permite una propuesta junto a la vigente).
  insert into public.conta_crm_cliente_responsable (account_id, party_id, area, user_id, estado, origen, bitrix_usuario, bitrix_campo)
    values (a, p3, 'general', a6, 'propuesta', 'bitrix', '9003', 'ASSIGNED_BY_ID');
  insert into public.conta_crm_tarea (account_id, party_id, titulo, vence_at) values (a, p2, 'Tarea sin responsable inventada', now()) returning id into t;
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  r := public.conta_crm_reparto_aceptar_todas(a);
  perform set_config('request.jwt.claims', '', true);
  if (select user_id from public.conta_crm_cliente_responsable where account_id = a and party_id = p2 and area = 'general' and estado = 'vigente') is distinct from a6 then
    raise exception 'PRUEBA CRMREP · 5a: la propuesta pasa a vigente. Sale %', r;
  end if;
  if (select user_id from public.conta_crm_cliente_responsable where account_id = a and party_id = p3 and area = 'general' and estado = 'vigente') is distinct from a7 then
    raise exception 'PRUEBA CRMREP · 5b: no pisa la vigente. Sale %', r;
  end if;
  if (select responsable_id from public.conta_crm_tarea where id = t) is distinct from a6 then raise exception 'PRUEBA CRMREP · 5c: la tarea abierta se asigna. Sale %', r; end if;
  if (r ->> 'aceptadas')::int <> 1 or r ->> 'frase' not like 'Aceptadas 1 propuestas de 1 clientes. Asignadas %' then
    raise exception 'PRUEBA CRMREP · 5d: la frase con las cifras. Sale %', r;
  end if;
end $$;

-- ── 6 · Barrido de los pares antiguos ─────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; c uuid := (select ref from crmrep where k = 'c2'); ct uuid; r jsonb;
begin
  -- La automática de 2 ya existe; aparece después una «Contestar a…» (como antes de esta migración).
  insert into public.conta_crm_tarea (account_id, titulo, vence_at) values (a, 'Contestar a Reparto Dos (correo)', now()) returning id into ct;
  update public.conta_crm_canal_conversacion set aviso_tarea_id = ct where id = c;
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  r := public.conta_crm_reparto_diagnostico(a);
  if (r ->> 'tareas_dobles')::int < 1 then raise exception 'PRUEBA CRMREP · 6a: el diagnóstico ve el par. Sale %', r -> 'tareas_dobles'; end if;
  r := public.conta_crm_reparto_unir_hilos(a);
  if (r ->> 'unidas')::int <> 1 then raise exception 'PRUEBA CRMREP · 6b: une el par. Sale %', r; end if;
  if (select estado from public.conta_crm_tarea where id = ct) <> 'cancelada' then raise exception 'PRUEBA CRMREP · 6c: cancelada'; end if;
  r := public.conta_crm_reparto_unir_hilos(a);
  if (r ->> 'unidas')::int <> 0 then raise exception 'PRUEBA CRMREP · 6d: el segundo barrido no encuentra nada. Sale %', r; end if;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ── 7 · Diagnóstico ────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; r jsonb; s jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
  r := public.conta_crm_reparto_diagnostico(a);
  perform set_config('request.jwt.claims', '', true);
  select x into s from jsonb_array_elements(r -> 'sin_casar') x where x ->> 'bitrix_id' = '9002';
  if s is null or s ->> 'nombre' <> 'Otra Inventada Bitrix' or (s ->> 'fichas')::int <> 1 or (s -> 'por_tipo' ->> 'company')::int <> 1 then
    raise exception 'PRUEBA CRMREP · 7a: 9002 no casa, con su nombre y su ficha de empresa. Sale %', r -> 'sin_casar';
  end if;
  if exists (select 1 from jsonb_array_elements(r -> 'sin_casar') x where x ->> 'bitrix_id' = '9001') then
    raise exception 'PRUEBA CRMREP · 7b: 9001 ya casa';
  end if;
  select x into s from jsonb_array_elements(r -> 'entidades') x where x ->> 'tipo' = 'company';
  if (s ->> 'fichas')::int < 2 or (s ->> 'casan')::int < 1 then raise exception 'PRUEBA CRMREP · 7c: las empresas con su recuento. Sale %', s; end if;
  if r -> 'tareas_sin_responsable' ->> 'total' is null then raise exception 'PRUEBA CRMREP · 7d: las tareas sin responsable'; end if;
end $$;

-- ── 8 · Seguridad ─────────────────────────────────────────────────────────────────────────────────────────────────
-- La empleada a7 (sin ajustes del CRM) no ve el diagnóstico ni recalcula.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_crm_reparto_diagnostico('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CRMREP · 8a: a7 no ve el diagnóstico';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_reparto_aceptar_todas('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CRMREP · 8b: a7 no acepta en bloque';
  exception when insufficient_privilege then null; end;
  begin perform public._conta_crm_tarea_absorber('c01a0000-0000-4000-8000-00000000000a', (select ref from crmrep where k = 'auto2')); raise exception 'PRUEBA CRMREP · 8c: una persona no llama a las piezas';
  exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);
-- La administradora de la B no toca la A.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ begin
  begin perform public.conta_crm_reparto_diagnostico('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CRMREP · 8d: la B no ve el diagnóstico de la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_reparto_recalcular('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CRMREP · 8e: la B no recalcula la A';
  exception when insufficient_privilege then null; end;
  begin perform public.conta_crm_reparto_unir_hilos('c01a0000-0000-4000-8000-00000000000a'); raise exception 'PRUEBA CRMREP · 8f: la B no une tareas de la A';
  exception when insufficient_privilege then null; end;
end $$;
reset role; select set_config('request.jwt.claims', '', true);
-- Una tarea de la B sin responsable no se toca al reasignar la A.
do $$
declare b constant uuid := 'c01b0000-0000-4000-8000-00000000000b'; pb uuid; t uuid;
begin
  insert into public.party (account_id, name, tax_id, source) values (b, 'Cliente De La B SL', public.party_nif('B00000034'), 'manual') returning id into pb;
  insert into public.conta_crm_tarea (account_id, party_id, titulo, vence_at) values (b, pb, 'Tarea de la B inventada', now()) returning id into t;
  perform public._conta_crm_reparto_reasignar('c01a0000-0000-4000-8000-00000000000a');
  if (select responsable_id from public.conta_crm_tarea where id = t) is not null then raise exception 'PRUEBA CRMREP · 8g: la A no reasigna tareas de la B'; end if;
end $$;

select 'PRUEBA CRMREP: todo en verde' as resultado;
rollback;
