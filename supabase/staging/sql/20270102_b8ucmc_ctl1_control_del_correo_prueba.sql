-- supabase/staging/sql/20270102_b8ucmc_ctl1_control_del_correo_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba de CTL1 (20270102T0900) y CTL2 (20270102T0910) en una transacción con ROLLBACK, en la cuenta del núcleo (semilla K02), con
-- clientes y correos inventados (T11). Nombra lo que usa: public.conta_drive_correo, public.conta_drive_correo_remitente, public.conta_drive_conexion.
--   1. De quién es un correo: uno, varios, nadie, del despacho, lo que dijo una persona. Otra cuenta no cuenta.
--   2. Lo que ya lleva la pasada de siempre no se mira dos veces; un correo que el CRM no conoce, sí.
--   3. Un correo que falla tres veces se dice; en cuanto el remitente tiene cliente, se vuelve a mirar solo.
--   4. La pantalla: la lee y decide un administrador; otro, no. Cerrado se queda cerrado.
--   5. El aviso de la mañana cuenta lo que falta y dice si el control está parado.
--   6. Recuperar: solo hacia atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CTL1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20270102T0900_b8ucmc_ctl1_control_del_correo.sql
\i supabase/migrations/20270102T0900_b8ucmc_ctl1_control_del_correo.sql

create function pg_temp.igual(p_que text, p_hay text, p_toca text) returns void language plpgsql as $$
begin if p_hay is distinct from p_toca then raise exception 'PRUEBA CTL1 · %: hay «%» y toca «%»', p_que, p_hay, p_toca; end if; end $$;
create function pg_temp.falla(p_sql text, p_que text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm !~ p_que then raise exception 'PRUEBA CTL1: falla por otra cosa: %', sqlerrm; end if;
    return;
  end;
  raise exception 'PRUEBA CTL1: tenía que fallar: %', p_sql;
end $$;

insert into public.party (id, account_id, name, tax_id) values
  ('c7110000-0000-4000-8000-000000000001', 'c0e20000-0000-4000-8000-0000000000e0', 'Cliente Inventado Uno', 'B00000001'),
  ('c7110000-0000-4000-8000-000000000002', 'c0e20000-0000-4000-8000-0000000000e0', 'Cliente Inventado Dos', 'B00000002');
insert into public.conta_crm_cliente_dato (account_id, party_id, datos) values
  ('c0e20000-0000-4000-8000-0000000000e0', 'c7110000-0000-4000-8000-000000000001', '{"correo":"uno@inventado.example; varios@inventado.example"}'),
  ('c0e20000-0000-4000-8000-0000000000e0', 'c7110000-0000-4000-8000-000000000002', '{"correo":"varios@inventado.example"}');
insert into public.conta_crm_canal_buzon (id, account_id, user_id, correo, compartido, estado) values
  ('c7110000-0000-4000-8000-0000000000b1', 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e1', 'contacto@despachoinventado.example', true, 'conectada');
delete from public.conta_drive_conexion where account_id = 'c0e20000-0000-4000-8000-0000000000e0';
insert into public.conta_drive_conexion (account_id, estado, activa, carpeta_madre_id, guardar_desde) values ('c0e20000-0000-4000-8000-0000000000e0', 'conectada', true, 'inventada-madre', now() - interval '10 days');

-- 1
create function pg_temp.quien(p_de text, p_cuenta uuid default 'c0e20000-0000-4000-8000-0000000000e0') returns jsonb language sql as
$$ select public._conta_drive_control_cliente(p_cuenta, p_de, 'c7110000-0000-4000-8000-0000000000b1', 'noesta') $$;
select pg_temp.igual('1 uno', pg_temp.quien('UNO@inventado.example')->>'party', 'c7110000-0000-4000-8000-000000000001');
select pg_temp.igual('1 varios', pg_temp.quien('varios@inventado.example')->>'motivo', 'varios_clientes');
select pg_temp.igual('1 varios, cuáles', jsonb_array_length(pg_temp.quien('varios@inventado.example')->'candidatos')::text, '2');
select pg_temp.igual('1 nadie', pg_temp.quien('nadie@otrositio.example')->>'motivo', 'sin_cliente');
select pg_temp.igual('1 despacho', pg_temp.quien('ana@despachoinventado.example')->>'motivo', 'despacho');
select pg_temp.igual('1 automático', pg_temp.quien('noreply@otrositio.example')->>'motivo', 'automatico');
select pg_temp.igual('1 otra cuenta', pg_temp.quien('uno@inventado.example', gen_random_uuid())->>'party', null);

-- 2 · Uno del CRM con cliente y sin copiar (lo lleva la pasada de siempre) y otro que el CRM no conoce.
insert into public.conta_crm_canal_conversacion (id, account_id, canal, contacto, estado) values ('c7110000-0000-4000-8000-0000000000c1', 'c0e20000-0000-4000-8000-0000000000e0', 'correo', 'uno@inventado.example', 'sin_contestar');
insert into public.conta_crm_canal_mensaje (id, account_id, conversacion_id, direccion, proveedor_id, tipo, buzon_id, gmail_id, adjuntos, estado, momento_at, origen) values
  ('c7110000-0000-4000-8000-0000000000d1', 'c0e20000-0000-4000-8000-0000000000e0', 'c7110000-0000-4000-8000-0000000000c1', 'entrada', 'ctl1-uno', 'correo', 'c7110000-0000-4000-8000-0000000000b1', 'g1', true, 'recibido', now() - interval '2 days', 'correo');
select pg_temp.igual('2 en marcha', (select string_agg(x->>'gmail_id', ',') from jsonb_array_elements(public._conta_drive_control_nuevos('c0e20000-0000-4000-8000-0000000000e0', 'c7110000-0000-4000-8000-0000000000b1', array['g1', 'g2'])) x), 'g2');
select public._conta_drive_mensaje_hecho('c7110000-0000-4000-8000-0000000000d1', 'hecho', 1);
select pg_temp.igual('2 acabado, falta cuadrarlo', (select string_agg(x->>'mensaje_id', ',') from jsonb_array_elements(public._conta_drive_control_nuevos('c0e20000-0000-4000-8000-0000000000e0', 'c7110000-0000-4000-8000-0000000000b1', array['g1'])) x), 'c7110000-0000-4000-8000-0000000000d1');
select pg_temp.igual('2 del crm', jsonb_array_length(public._conta_drive_control_del_crm('c0e20000-0000-4000-8000-0000000000e0'))::text, case when (select control_desde from public.conta_drive_conexion where account_id = 'c0e20000-0000-4000-8000-0000000000e0') is null then '1' else '0' end);

-- 3
create function pg_temp.apuntar(p_g text, p_de text, p_estado text, p_motivo text, p_mas jsonb default '{}') returns void language sql as $$
  select public._conta_drive_control_apuntar(jsonb_build_object('cuenta', 'c0e20000-0000-4000-8000-0000000000e0', 'buzon_id', 'c7110000-0000-4000-8000-0000000000b1', 'gmail_id', p_g, 'de', p_de, 'asunto', 'Facturas inventadas',
    'momento_at', now() - interval '1 day', 'estado', p_estado, 'motivo', p_motivo) || p_mas) $$;
create function pg_temp.fila(p_g text) returns text language sql as $$ select estado || ':' || coalesce(motivo, '') || ':' || intentos from public.conta_drive_correo where gmail_id = p_g $$;
select pg_temp.apuntar('g3', 'nuevo@otrositio.example', 'mirando', null) from generate_series(1, 2);
select pg_temp.igual('3 dos intentos', pg_temp.fila('g3'), 'mirando::2');
select pg_temp.apuntar('g3', 'nuevo@otrositio.example', 'mirando', null);
select public._conta_drive_control_reintentar('c0e20000-0000-4000-8000-0000000000e0');
select pg_temp.igual('3 tres intentos', pg_temp.fila('g3'), 'falta:fallo:3');
select pg_temp.apuntar('g4', 'luego@otrositio.example', 'falta', 'sin_cliente', '{"adjuntos":[{"n":"f.pdf","e":"falta","m":"sin_cliente"}]}');
select pg_temp.igual('3 sigue sin cliente', jsonb_array_length(public._conta_drive_control_reintentar('c0e20000-0000-4000-8000-0000000000e0'))::text, '0');
update public.conta_crm_cliente_dato set datos = '{"correo":"luego@otrositio.example"}' where party_id = 'c7110000-0000-4000-8000-000000000002';
select pg_temp.igual('3 ya tiene cliente', public._conta_drive_control_reintentar('c0e20000-0000-4000-8000-0000000000e0')->0->>'gmail_id', 'g4');

-- 4
select pg_temp.apuntar('g5', 'otro@otrositio.example', 'falta', 'sin_cliente'), pg_temp.apuntar('g6', 'otro@otrositio.example', 'falta', 'sin_cliente'), pg_temp.apuntar('g7', 'publi@otrositio.example', 'falta', 'sin_cliente');
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare c constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; b constant uuid := 'c7110000-0000-4000-8000-0000000000b1'; v jsonb;
begin
  v := public.conta_drive_control_leer(c);
  perform pg_temp.igual('4 lista', jsonb_array_length(v->'lista')::text, '5');
  perform pg_temp.igual('4 buscar', public.conta_drive_control_clientes(c, 'inventado uno')->0->>'id', 'c7110000-0000-4000-8000-000000000001');
  perform pg_temp.igual('4 siempre', public.conta_drive_control_decidir(c, b, 'g5', 'cliente', 'c7110000-0000-4000-8000-000000000001', true, 'Persona Inventada')->>'correos', '2');
  perform pg_temp.igual('4 ignorar', public.conta_drive_control_decidir(c, b, 'g7', 'ignorar')->>'correos', '1');
  perform public.conta_drive_control_decidir(c, b, 'g3', 'cerrar');
  perform pg_temp.falla(format('select public.conta_drive_control_decidir(%L, %L, %L, %L, %L)', c, b, 'g5', 'cliente', gen_random_uuid()), 'no es de esta cuenta');
  perform pg_temp.falla(format('select public.conta_drive_control_leer(%L)', gen_random_uuid()), 'Solo un administrador');
  perform pg_temp.falla('select 1 from public.conta_drive_correo', 'permission denied');
  perform pg_temp.igual('6 hacia atrás', public.conta_drive_control_desde(c, (now() - interval '30 days')::date)->>'cambia', 'true');
  perform pg_temp.igual('6 no hacia delante', public.conta_drive_control_desde(c, (now() - interval '5 days')::date)->>'cambia', 'false');
end $$;
reset role;
select pg_temp.igual('4 los dos del remitente', pg_temp.fila('g5') || pg_temp.fila('g6'), 'reintentar:sin_cliente:0reintentar:sin_cliente:0');
select pg_temp.igual('4 recordado', pg_temp.quien('otro@otrositio.example')->>'party', 'c7110000-0000-4000-8000-000000000001');
select pg_temp.apuntar('g3', 'nuevo@otrositio.example', 'falta', 'sin_cliente');
select pg_temp.igual('4 cerrado se queda', split_part(pg_temp.fila('g3'), ':', 1), 'cerrado');

-- 7 · La carpeta que puede ser suya: una de las propuestas, o una nueva, para todos sus correos.
select pg_temp.apuntar('h1', 'uno@inventado.example', 'falta', 'carpeta_dudosa', '{"party_id":"c7110000-0000-4000-8000-000000000001","carpetas":[{"id":"carpeta-inventada-1","nombre":"INVENTADO"}]}'),
       pg_temp.apuntar('h2', 'uno@inventado.example', 'falta', 'carpeta_dudosa', '{"party_id":"c7110000-0000-4000-8000-000000000001","carpetas":[{"id":"carpeta-inventada-1","nombre":"INVENTADO"}]}');
set local role authenticated;
do $$
declare c constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; b constant uuid := 'c7110000-0000-4000-8000-0000000000b1';
begin
  perform pg_temp.falla(format('select public.conta_drive_control_decidir(%L, %L, %L, %L, p_carpeta := %L)', c, b, 'h1', 'carpeta', 'otra-carpeta-cualquiera'), 'no es una de las propuestas');
  perform pg_temp.igual('7 las dos', public.conta_drive_control_decidir(c, b, 'h1', 'carpeta', p_carpeta => 'carpeta-inventada-1')->>'correos', '2');
end $$;
reset role;
select pg_temp.igual('7 apuntada', (select folder_id || origen from public.conta_drive_cliente where party_id = 'c7110000-0000-4000-8000-000000000001'), 'carpeta-inventada-1apuntada');

-- 5 · En staging puede haber otra conexión encendida: aquí, solo la de la prueba (se deshace con el ROLLBACK).
update public.conta_drive_conexion set activa = false where account_id <> 'c0e20000-0000-4000-8000-0000000000e0' and activa;
select pg_temp.apuntar('g8', 'algo@otrositio.example', 'falta', 'sin_cliente'), pg_temp.apuntar('g9', 'noreply@otrositio.example', 'falta', 'automatico');
create temp table _ctl1_aviso (asunto text, texto text) on commit drop;
create or replace function public._queue_system_alert(p_kind text, p_subject text, p_message text, p_debounce_kind text default null, p_debounce_window interval default interval '20 hours') returns void
language sql as $$ insert into pg_temp._ctl1_aviso values (p_subject, p_message) $$;
select public._conta_drive_control_aviso();
select pg_temp.igual('5 cuenta lo que falta', (select asunto from _ctl1_aviso), '1 correo con documentos que no han llegado a su sitio');
select pg_temp.igual('5 parado', (select (texto like '%OJO: el control no ha podido%')::text from _ctl1_aviso), 'true');

-- 6 · CTL2: desde el 1 de diciembre, y la vuelta atrás.
update public.conta_drive_conexion set control_desde = timestamptz '2027-01-02 09:00+00', control_entero_at = now() where account_id = 'c0e20000-0000-4000-8000-0000000000e0';
\i supabase/migrations/20270102T0910_b8ucmc_ctl2_recuperar_diciembre.sql
\i supabase/migrations/20270102T0910_b8ucmc_ctl2_recuperar_diciembre.sql
select pg_temp.igual('6 desde el 1/12', (select to_char(control_desde at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI') || coalesce(control_entero_at::text, '') from public.conta_drive_conexion where account_id = 'c0e20000-0000-4000-8000-0000000000e0'), '01/12/2026 00:00');
\i supabase/vuelta-atras/20270102T0910_b8ucmc_ctl2_recuperar_diciembre.down.sql
\i supabase/vuelta-atras/20270102T0900_b8ucmc_ctl1_control_del_correo.down.sql
select pg_temp.igual('vuelta atrás', to_regclass('public.conta_drive_correo')::text, null);
select 'PRUEBA CTL1: bien.' as resultado;
rollback;
