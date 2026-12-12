-- supabase/staging/sql/20261212_cw8_crm_wa_inteligente_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CW8 (20261212T1805_cw8_crm_wa_inteligente): el número
-- inteligente de WhatsApp. Todo en una transacción con ROLLBACK: staging no cambia.
-- Nombra lo que cambia: public.conta_crm_canal_mensaje (disparadores conta_crm_canal_mensaje_cw8_salida y
-- conta_crm_canal_mensaje_cw8_entrada) y public.conta_crm_canal_conversacion (disparador
-- conta_crm_canal_conversacion_cw8_contestada), y lo nuevo: public.conta_crm_canal_wa_inteligente_guardar(uuid,jsonb),
-- public.conta_crm_canal_wa_inteligente(uuid), public.conta_crm_conversacion_pasar(uuid,uuid,uuid,text) y
-- public.conta_crm_canal_wa_avisar().
--
-- Un despacho inventado con administradora (Admin), Ana y Luis (Rentas), Marta (Laboral) y Lectora (Laboral, solo
-- leer), y otra cuenta sin ajustes. Por sus CAMINOS, con mensajes simulados como los que trae Meta:
--   1. Solo un administrador guarda los ajustes; quien trabaja no.
--   2. Cliente conocido → su responsable.
--   3. «declaración» y «renta» → Rentas, por turnos (uno a Ana y otro a Luis).
--   4. Un desconocido sin palabras → el menú; la respuesta automática no da la conversación por contestada; «2» → Laboral.
--   5. Firma: lo que escribe Ana sale «*Ana Inventada*: …»; la Lectora no puede escribir.
--   6. Pasar a otra cola con nota: nuevo responsable, líneas internas y aviso.
--   7. Avisos sin respuesta: a la persona y al encargado, una vez por racha.
--   8. Fuera de horario: respuesta automática una sola vez en 12 h.
--   9. Una cuenta sin ajustes sigue como antes: sin reparto, sin firma.
--  10. La vuelta atrás, con todo esto dentro: quita lo del CW8 y los mensajes y responsables se quedan.

begin;
set local statement_timeout = '60s';
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CW8: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_conversacion_pasar(uuid,uuid,uuid,text)') is null then raise exception 'PRUEBA CW8 · 0: falta la 1805 delante.'; end if;
end $$;

insert into public.accounts (id, name, slug) values ('cf000000-0000-4000-8000-0000000008b1', 'Cuenta de prueba CW8', 'prueba-cw8'),
                                                    ('cf000000-0000-4000-8000-0000000008b2', 'Otra cuenta CW8', 'prueba-cw8-otra');
insert into auth.users (id, email) values ('cf000000-0000-4000-8000-0000000008c1', 'admin.cw8@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000008c2', 'ana.cw8@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000008c3', 'luis.cw8@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000008c4', 'marta.cw8@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000008c5', 'lectora.cw8@despacho.example.com'),
                                         ('cf000000-0000-4000-8000-0000000008c6', 'otra.cw8@otro.example.com');
insert into public.user_profiles (user_id, account_id, role, active, display_name) values
  ('cf000000-0000-4000-8000-0000000008c1', 'cf000000-0000-4000-8000-0000000008b1', 'admin', true, 'Admin Inventada'),
  ('cf000000-0000-4000-8000-0000000008c2', 'cf000000-0000-4000-8000-0000000008b1', 'worker', true, 'Ana Inventada'),
  ('cf000000-0000-4000-8000-0000000008c3', 'cf000000-0000-4000-8000-0000000008b1', 'worker', true, 'Luis Inventado'),
  ('cf000000-0000-4000-8000-0000000008c4', 'cf000000-0000-4000-8000-0000000008b1', 'worker', true, 'Marta Inventada'),
  ('cf000000-0000-4000-8000-0000000008c5', 'cf000000-0000-4000-8000-0000000008b1', 'worker', true, 'Lectora Inventada'),
  ('cf000000-0000-4000-8000-0000000008c6', 'cf000000-0000-4000-8000-0000000008b2', 'admin', true, 'Otra Inventada');
create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.conta_crm_crear_objeto('cf000000-0000-4000-8000-0000000008b1', 'prospecto', 'Prospecto', 'Prospectos');
select public.conta_crm_crear_objeto('cf000000-0000-4000-8000-0000000008b2', 'prospecto', 'Prospecto', 'Prospectos');
insert into _p values ('cliente', public.conta_crm_crear_registro('cf000000-0000-4000-8000-0000000008b1', 'prospecto',
  '{"titulo": "Cliente conocido CW8", "telefono": "+34600000081"}', 'prueba'));
update public.conta_crm_registro set responsable_id = 'cf000000-0000-4000-8000-0000000008c4' where id = (select id from _p where clave = 'cliente');
select public.conta_crm_canal_wa_guardar('cf000000-0000-4000-8000-0000000008b1', '900000000000081', '900000000000080', '+34 600 00 00 80', 'prueba');
select public.conta_crm_canal_wa_guardar('cf000000-0000-4000-8000-0000000008b2', '900000000000082', '900000000000083', '+34 600 00 00 82', 'prueba');

-- Un mensaje simulado como lo apunta el webhook de Meta.
create function pg_temp.entra(p_numero text, p_de text, p_wamid text, p_texto text) returns uuid language plpgsql as $f$
declare e uuid;
begin
  insert into public.conta_crm_canal_entrada (cuerpo, estado) values ('{}', 'trabajando') returning id into e;
  perform public.conta_crm_canal_wa_apuntar(e, jsonb_build_array(jsonb_build_object('phoneNumberId', p_numero, 'de', p_de, 'nombre', 'Persona ' || p_de,
    'wamid', p_wamid, 'ts', now()::text, 'tipo', 'text', 'texto', p_texto)), '[]'::jsonb);
  return (select id from public.conta_crm_canal_conversacion where contacto = p_de and canal = 'whatsapp');
end $f$;

-- 1 · Guardar los ajustes: quien trabaja no puede; la administradora sí.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000008c2', 'role', 'authenticated')::text, true);
do $$ begin
  perform public.conta_crm_canal_wa_inteligente_guardar('cf000000-0000-4000-8000-0000000008b1', '{"encendido": true}');
  raise exception 'PRUEBA CW8 · 1: Ana (no administradora) guardó los ajustes.';
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000008c1', 'role', 'authenticated')::text, true);
do $$
declare r jsonb; l jsonb;
begin
  r := public.conta_crm_canal_wa_inteligente_guardar('cf000000-0000-4000-8000-0000000008b1', $j${
    "encendido": true, "firma": true,
    "horario": {"dias": [1, 2, 3, 4, 5, 6, 7], "desde": "00:00", "hasta": "24:00", "zona": "Europe/Madrid"},
    "fuera_horario_texto": "Te contestamos mañana a primera hora.",
    "menu_texto": "Responde 1 Renta, 2 Laboral, 3 Otros",
    "aviso_persona_min": 5, "aviso_encargado_min": 20,
    "colas": [
      {"clave": "r", "nombre": "Rentas", "reparto": "turnos", "personas": [
        {"user_id": "cf000000-0000-4000-8000-0000000008c2", "puede": "escribir"}, {"user_id": "cf000000-0000-4000-8000-0000000008c3", "puede": "escribir"}]},
      {"clave": "l", "nombre": "Laboral", "reparto": "menos_carga", "encargado": "cf000000-0000-4000-8000-0000000008c1", "personas": [
        {"user_id": "cf000000-0000-4000-8000-0000000008c4", "puede": "escribir"}, {"user_id": "cf000000-0000-4000-8000-0000000008c5", "puede": "leer"}]},
      {"clave": "g", "nombre": "General", "personas": [{"user_id": "cf000000-0000-4000-8000-0000000008c1"}]}],
    "reglas": [
      {"tipo": "cliente_conocido"},
      {"tipo": "palabras", "palabras": ["renta", "declaración"], "cola": "r"},
      {"tipo": "palabras", "palabras": ["nómina", "2"], "cola": "l"},
      {"tipo": "palabras", "palabras": ["1"], "cola": "r"},
      {"tipo": "siempre", "cola": "g"}]}$j$);
  if r->>'texto' not like 'Guardado: 3 colas y 5 reglas.%' then raise exception 'PRUEBA CW8 · 1 guardar: %', r; end if;
  l := public.conta_crm_canal_wa_inteligente('cf000000-0000-4000-8000-0000000008b1');
  if jsonb_array_length(l->'colas') <> 3 or jsonb_array_length(l->'reglas') <> 5 or (l->>'puede_cambiar')::boolean is not true
     or jsonb_array_length(l->'personas') <> 5 then
    raise exception 'PRUEBA CW8 · 1 leer: %', l;
  end if;
  insert into _p select 'rentas', id from public.conta_crm_canal_cola where nombre = 'Rentas' and account_id = 'cf000000-0000-4000-8000-0000000008b1';
  insert into _p select 'laboral', id from public.conta_crm_canal_cola where nombre = 'Laboral' and account_id = 'cf000000-0000-4000-8000-0000000008b1';
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- 2 y 3 · Cliente conocido, y Rentas por turnos.
do $$
declare c1 uuid; c2 uuid; c3 uuid; r1 record; r2 record; r3 record;
begin
  c1 := pg_temp.entra('900000000000081', '34600000081', 'wamid.CW8.1', 'Hola, una duda');
  c2 := pg_temp.entra('900000000000081', '34600000082', 'wamid.CW8.2', 'Quiero hacer la declaración');
  c3 := pg_temp.entra('900000000000081', '34600000083', 'wamid.CW8.3', 'RENTA 2026');
  select * into r1 from public.conta_crm_canal_conversacion where id = c1;
  select * into r2 from public.conta_crm_canal_conversacion where id = c2;
  select * into r3 from public.conta_crm_canal_conversacion where id = c3;
  if r1.responsable is distinct from 'cf000000-0000-4000-8000-0000000008c4' or r1.asignado_motivo not like 'Regla 1: es cliente%' then
    raise exception 'PRUEBA CW8 · 2 cliente conocido: %', row_to_json(r1);
  end if;
  if r2.cola_id is distinct from (select id from _p where clave = 'rentas') or r3.cola_id is distinct from r2.cola_id
     or r2.responsable is null or r3.responsable is null or r2.responsable = r3.responsable
     or r2.asignado_motivo not like 'Regla 2: dice «declaracion»%' then
    raise exception 'PRUEBA CW8 · 3 turnos: %, %', row_to_json(r2), row_to_json(r3);
  end if;
  if not exists (select 1 from public.conta_crm_aviso where user_id = r2.responsable and objeto = 'conversacion' and objeto_id = c2) then
    raise exception 'PRUEBA CW8 · 3: sin aviso a quien le toca.';
  end if;
  insert into _p values ('c1', c1), ('c2', c2), ('c3', c3);
end $$;

-- 4 · El menú, la respuesta automática que no cuenta como contestada, y «2» → Laboral.
do $$
declare c uuid; r record; m record;
begin
  c := pg_temp.entra('900000000000081', '34600000084', 'wamid.CW8.4', 'Buenas tardes');
  select * into r from public.conta_crm_canal_conversacion where id = c;
  select * into m from public.conta_crm_canal_mensaje where conversacion_id = c and direccion = 'salida';
  if r.responsable is not null or r.menu_at is null or m.origen <> 'automatica' or m.texto <> 'Responde 1 Renta, 2 Laboral, 3 Otros' then
    raise exception 'PRUEBA CW8 · 4 menú: %, %', row_to_json(r), row_to_json(m);
  end if;
  perform public.conta_crm_canal_wa_resultado(m.id, 'wamid.CW8.MENU');
  if (select estado from public.conta_crm_canal_conversacion where id = c) <> 'sin_contestar' then
    raise exception 'PRUEBA CW8 · 4: la respuesta automática dio la conversación por contestada.';
  end if;
  perform pg_temp.entra('900000000000081', '34600000084', 'wamid.CW8.5', ' 2 ');
  select * into r from public.conta_crm_canal_conversacion where id = c;
  if r.cola_id is distinct from (select id from _p where clave = 'laboral') or r.responsable is distinct from 'cf000000-0000-4000-8000-0000000008c4' then
    raise exception 'PRUEBA CW8 · 4 «2»: %', row_to_json(r);
  end if;
  if (select count(*) from public.conta_crm_canal_mensaje where conversacion_id = c and direccion = 'salida') <> 1 then
    raise exception 'PRUEBA CW8 · 4: el menú salió dos veces.';
  end if;
  insert into _p values ('c4', c);
end $$;

-- 5 · Firma y permiso de solo leer.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000008c2', 'role', 'authenticated')::text, true);
do $$
declare v uuid; t text;
begin
  v := public.conta_crm_mandar_mensaje((select registro_id from public.conta_crm_canal_conversacion where id = (select id from _p where clave = 'c2')), 'whatsapp', null, 'Hola, te ayudo');
  select texto into t from public.conta_crm_canal_mensaje where id = v;
  if t is distinct from E'*Ana Inventada*:\nHola, te ayudo' then raise exception 'PRUEBA CW8 · 5 firma: %', t; end if;
  insert into _p values ('m_ana', v);
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000008c5', 'role', 'authenticated')::text, true);
do $$ begin
  perform public.conta_crm_mandar_mensaje((select registro_id from public.conta_crm_canal_conversacion where id = (select id from _p where clave = 'c4')), 'whatsapp', null, 'Hola');
  raise exception 'PRUEBA CW8 · 5: la Lectora escribió.';
exception when insufficient_privilege then null;
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$ begin
  perform public.conta_crm_canal_wa_resultado((select id from _p where clave = 'm_ana'), 'wamid.CW8.ANA');
  if (select estado from public.conta_crm_canal_conversacion where id = (select id from _p where clave = 'c2')) <> 'contestada' then
    raise exception 'PRUEBA CW8 · 5: lo que escribió Ana no dio la conversación por contestada.';
  end if;
end $$;

-- 6 · Pasar a Laboral con nota.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000008c2', 'role', 'authenticated')::text, true);
do $$
declare r jsonb; c record;
begin
  r := public.conta_crm_conversacion_pasar((select id from _p where clave = 'c2'), (select id from _p where clave = 'laboral'), null, 'Es de una nómina, no de la renta');
  if r->>'texto' <> 'Pasada a Marta Inventada (Laboral). Le ha llegado un aviso.' then raise exception 'PRUEBA CW8 · 6: %', r; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare c record;
begin
  select * into c from public.conta_crm_canal_conversacion where id = (select id from _p where clave = 'c2');
  if c.responsable <> 'cf000000-0000-4000-8000-0000000008c4' or c.asignado_motivo <> 'Pasada por Ana Inventada' then raise exception 'PRUEBA CW8 · 6: %', row_to_json(c); end if;
  if (select count(*) from public.conta_crm_comentario where objeto = 'conversacion' and objeto_id = c.id) <> 2 then raise exception 'PRUEBA CW8 · 6: faltan las líneas internas.'; end if;
  if not exists (select 1 from public.conta_crm_aviso where user_id = c.responsable and objeto_id = c.id and texto like 'Ana Inventada te ha pasado%') then
    raise exception 'PRUEBA CW8 · 6: sin aviso a Marta.';
  end if;
end $$;

-- 7 · Avisos sin respuesta: c3 (Rentas) a los 5 min a su persona; c4 (Laboral) a los 20 min también a la encargada.
do $$
declare n int; n2 int;
begin
  update public.conta_crm_canal_conversacion set ultima_entrada_at = now() - interval '10 minutes' where id = (select id from _p where clave = 'c3');
  update public.conta_crm_canal_conversacion set ultima_entrada_at = now() - interval '30 minutes' where id = (select id from _p where clave = 'c4');
  delete from public.conta_crm_aviso where account_id = 'cf000000-0000-4000-8000-0000000008b1';
  n := public.conta_crm_canal_wa_avisar();
  n2 := public.conta_crm_canal_wa_avisar();
  if n2 <> 0 then raise exception 'PRUEBA CW8 · 7: avisó dos veces (% y %).', n, n2; end if;
  if not exists (select 1 from public.conta_crm_aviso where objeto_id = (select id from _p where clave = 'c3') and texto like '%sin respuesta en WhatsApp.') then
    raise exception 'PRUEBA CW8 · 7: sin aviso a la persona de c3.';
  end if;
  if not exists (select 1 from public.conta_crm_aviso where objeto_id = (select id from _p where clave = 'c4') and user_id = 'cf000000-0000-4000-8000-0000000008c1'
                  and texto like 'En Laboral,%') then
    raise exception 'PRUEBA CW8 · 7: sin aviso a la encargada de Laboral.';
  end if;
end $$;

-- 8 · Fuera de horario: nunca es horario; respuesta automática una sola vez y a General.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000008c1', 'role', 'authenticated')::text, true);
do $$
declare l jsonb;
begin
  l := public.conta_crm_canal_wa_inteligente('cf000000-0000-4000-8000-0000000008b1');
  perform public.conta_crm_canal_wa_inteligente_guardar('cf000000-0000-4000-8000-0000000008b1', jsonb_build_object(
    'encendido', true, 'firma', true, 'horario', '{"dias": [], "desde": "09:00", "hasta": "19:00"}'::jsonb,
    'fuera_horario_texto', 'Te contestamos mañana a primera hora.',
    'colas', (select jsonb_agg(c - 'personas' || jsonb_build_object('personas', c->'personas')) from jsonb_array_elements(l->'colas') c),
    'reglas', jsonb_build_array(jsonb_build_object('tipo', 'fuera_horario', 'cola', (select c->>'id' from jsonb_array_elements(l->'colas') c where c->>'nombre' = 'General')),
                                jsonb_build_object('tipo', 'siempre', 'cola', (select c->>'id' from jsonb_array_elements(l->'colas') c where c->>'nombre' = 'Rentas')))));
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare c uuid; r record;
begin
  c := pg_temp.entra('900000000000081', '34600000085', 'wamid.CW8.6', 'Hola');
  perform pg_temp.entra('900000000000081', '34600000085', 'wamid.CW8.7', 'Hola otra vez');
  select * into r from public.conta_crm_canal_conversacion where id = c;
  if (select count(*) from public.conta_crm_canal_mensaje where conversacion_id = c and direccion = 'salida' and texto = 'Te contestamos mañana a primera hora.') <> 1
     or r.responsable is distinct from 'cf000000-0000-4000-8000-0000000008c1' or r.asignado_motivo not like 'Regla 1: fuera de horario → General' then
    raise exception 'PRUEBA CW8 · 8: %', row_to_json(r);
  end if;
end $$;

-- 9 · Una cuenta sin ajustes, como antes.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cf000000-0000-4000-8000-0000000008c6', 'role', 'authenticated')::text, true);
do $$ begin
  if (select count(*) from public.conta_crm_canal_cola where account_id = 'cf000000-0000-4000-8000-0000000008b1') <> 0 then
    raise exception 'PRUEBA CW8 · 9: otra cuenta ve las colas.';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
do $$
declare c uuid; r record;
begin
  c := pg_temp.entra('900000000000082', '34600000086', 'wamid.CW8.8', 'renta');
  select * into r from public.conta_crm_canal_conversacion where id = c;
  if r.responsable is not null or r.cola_id is not null or r.asignado_motivo is not null
     or exists (select 1 from public.conta_crm_canal_mensaje where conversacion_id = c and direccion = 'salida') then
    raise exception 'PRUEBA CW8 · 9: %', row_to_json(r);
  end if;
end $$;

-- 10 · La vuelta atrás sobre estos datos.
create temp table _antes on commit drop as
  select (select count(*) from public.conta_crm_canal_mensaje where account_id = 'cf000000-0000-4000-8000-0000000008b1') mensajes,
         (select count(*) from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000008b1' and responsable is not null) con_responsable;
\i supabase/vuelta-atras/20261212T1805_cw8_crm_wa_inteligente.down.sql
do $$ begin
  if to_regclass('public.conta_crm_canal_cola') is not null or to_regclass('public.conta_crm_canal_wa_ajuste') is not null
     or to_regprocedure('public.conta_crm_conversacion_pasar(uuid,uuid,uuid,text)') is not null
     or exists (select 1 from pg_trigger where tgname like '%cw8%')
     or exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_crm_canal_conversacion' and column_name = 'cola_id') then
    raise exception 'PRUEBA CW8 · 10: la vuelta atrás dejó cosas del CW8.';
  end if;
  if (select count(*) from public.conta_crm_canal_mensaje where account_id = 'cf000000-0000-4000-8000-0000000008b1') <> (select mensajes from _antes)
     or (select count(*) from public.conta_crm_canal_conversacion where account_id = 'cf000000-0000-4000-8000-0000000008b1' and responsable is not null) <> (select con_responsable from _antes) then
    raise exception 'PRUEBA CW8 · 10: la vuelta atrás tocó mensajes o responsables.';
  end if;
end $$;

select 'PRUEBA CW8 · todo en verde' as resultado;
rollback;
