-- supabase/staging/sql/20270102_b8ucmc_waf1_ficheros_de_whatsapp_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba de WAF1 (20270102T1000) en una transacción con ROLLBACK, en la cuenta del núcleo (semilla K02), con clientes y
-- teléfonos inventados (T11). Nombra lo que usa: public.conta_drive_whatsapp, public.conta_drive_whatsapp_contacto, public.conta_drive_conexion.
--   1. Entran los mensajes con ficheros desde el día en que se cuadra; los de antes, no; los repetidos, una vez. Con Drive apagado, ninguno.
--   2. De quién es un teléfono: su ficha, uno, varios, nadie, lo que dijo una persona. Otra cuenta no cuenta.
--   3. Tres fallos se dicen; en cuanto el teléfono tiene cliente, se vuelve a mirar solo.
--   4. La pantalla: lo que ve y decide un administrador; nadie más.
--   5. El aviso. 6. La vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA WAF1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20270102T1000_b8ucmc_waf1_ficheros_de_whatsapp.sql
\i supabase/migrations/20270102T1000_b8ucmc_waf1_ficheros_de_whatsapp.sql

create function pg_temp.igual(p_que text, p_hay text, p_toca text) returns void language plpgsql as $$
begin if p_hay is distinct from p_toca then raise exception 'PRUEBA WAF1 · %: hay «%» y toca «%»', p_que, p_hay, p_toca; end if; end $$;
create function pg_temp.falla(p_sql text, p_que text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm !~ p_que then raise exception 'PRUEBA WAF1: falla por otra cosa: %', sqlerrm; end if;
    return;
  end;
  raise exception 'PRUEBA WAF1: tenía que fallar: %', p_sql;
end $$;

insert into public.party (id, account_id, name, tax_id) values
  ('c7120000-0000-4000-8000-000000000001', 'c0e20000-0000-4000-8000-0000000000e0', 'Cliente Inventado Uno', 'B00000001'),
  ('c7120000-0000-4000-8000-000000000002', 'c0e20000-0000-4000-8000-0000000000e0', 'Cliente Inventado Dos', 'B00000002');
insert into public.conta_crm_cliente_dato (account_id, party_id, datos) values
  ('c0e20000-0000-4000-8000-0000000000e0', 'c7120000-0000-4000-8000-000000000001', '{"telefono":"+34600000001"}'),
  ('c0e20000-0000-4000-8000-0000000000e0', 'c7120000-0000-4000-8000-000000000002', '{"telefono":"+34600000002"}');
delete from public.conta_drive_conexion where account_id = 'c0e20000-0000-4000-8000-0000000000e0';
insert into public.conta_drive_conexion (account_id, estado, activa, carpeta_madre_id, guardar_desde) values ('c0e20000-0000-4000-8000-0000000000e0', 'conectada', false, 'inventada-madre', now() - interval '10 days');

-- 1
create function pg_temp.llega(p_tel text, p_id text, p_hace interval default '1 day') returns int language sql as $$
  select public._conta_drive_whatsapp_llegan('c0e20000-0000-4000-8000-0000000000e0', jsonb_build_object('contacto', p_tel, 'nombre', 'Persona Inventada', 'ficha', null),
    jsonb_build_array(jsonb_build_object('id', p_id, 'momento', now() - p_hace, 'ficheros', '[{"id":"5","nombre":"f.pdf","bytes":9000}]'::jsonb))) $$;
select pg_temp.igual('1 apagado', pg_temp.llega('34600000001', '1')::text, '0');
update public.conta_drive_conexion set activa = true where account_id = 'c0e20000-0000-4000-8000-0000000000e0';
select pg_temp.igual('1 entra', pg_temp.llega('34600000001', '1')::text, '1');
select pg_temp.igual('1 repetido', pg_temp.llega('34600000001', '1')::text, '0');
select pg_temp.igual('1 de antes', pg_temp.llega('34600000001', '2', '20 days')::text, '0');
update public.conta_drive_conexion set control_desde = now() - interval '30 days' where account_id = 'c0e20000-0000-4000-8000-0000000000e0';
select pg_temp.igual('1 de antes, recuperando', pg_temp.llega('34600000001', '2', '20 days')::text, '1');
select pg_temp.igual('1 sin teléfono también entra', pg_temp.llega(null, '3')::text, '1');

-- 2
create function pg_temp.quien(p_tel text, p_cuenta uuid default 'c0e20000-0000-4000-8000-0000000000e0') returns jsonb language sql as $$ select public._conta_drive_whatsapp_cliente(p_cuenta, p_tel, null) $$;
select pg_temp.igual('2 uno', pg_temp.quien('+34600000001')->>'party', 'c7120000-0000-4000-8000-000000000001');
select pg_temp.igual('2 nadie', pg_temp.quien('+34600000009')->>'motivo', 'sin_cliente');
select pg_temp.igual('2 sin teléfono', pg_temp.quien(null)->>'motivo', 'sin_cliente');
select pg_temp.igual('2 otra cuenta', pg_temp.quien('+34600000001', gen_random_uuid())->>'party', null);
update public.conta_crm_cliente_dato set datos = '{"telefono":"+34600000001"}' where party_id = 'c7120000-0000-4000-8000-000000000002';
select pg_temp.igual('2 varios', pg_temp.quien('+34600000001')->>'motivo', 'varios_clientes');
select pg_temp.igual('2 varios, cuáles', jsonb_array_length(pg_temp.quien('+34600000001')->'candidatos')::text, '2');
update public.conta_crm_cliente_dato set datos = '{"telefono":"+34600000002"}' where party_id = 'c7120000-0000-4000-8000-000000000002';

-- 3
create function pg_temp.fila(p_ref text) returns text language sql as $$ select estado || ':' || coalesce(motivo, '') || ':' || intentos from public.conta_drive_whatsapp where ref = p_ref $$;
create function pg_temp.apuntar(p_ref text, p_estado text, p_motivo text, p_mas jsonb default '{}') returns void language sql as $$
  select public._conta_drive_whatsapp_apuntar(jsonb_build_object('cuenta', 'c0e20000-0000-4000-8000-0000000000e0', 'ref', p_ref, 'estado', p_estado, 'motivo', p_motivo) || p_mas) $$;
select pg_temp.igual('3 tocan las tres', jsonb_array_length(public._conta_drive_whatsapp_toca('c0e20000-0000-4000-8000-0000000000e0'))::text, '3');
select pg_temp.igual('3 con su cliente', (select x->'quien'->>'party' from jsonb_array_elements(public._conta_drive_whatsapp_toca('c0e20000-0000-4000-8000-0000000000e0')) x where x->>'ref' = 'bitrix:1'), 'c7120000-0000-4000-8000-000000000001');
select pg_temp.apuntar('bitrix:1', 'mirando', null) from generate_series(1, 3);
select pg_temp.igual('3 tres intentos', pg_temp.fila('bitrix:1'), 'mirando::3');
select public._conta_drive_whatsapp_toca('c0e20000-0000-4000-8000-0000000000e0');
select pg_temp.igual('3 falla', pg_temp.fila('bitrix:1'), 'falta:fallo:3');
select pg_temp.apuntar('bitrix:2', 'completo', null, '{"party_id":"c7120000-0000-4000-8000-000000000001","adjuntos":[{"n":"f.pdf","e":"copiado"}]}');
select pg_temp.igual('3 completo', pg_temp.fila('bitrix:2'), 'completo::0');
select pg_temp.llega('34600000009', '4'), pg_temp.llega('34600000009', '5'), pg_temp.llega('34600000008', '6');
select pg_temp.apuntar('bitrix:' || n, 'falta', 'sin_cliente', '{"adjuntos":[{"n":"f.pdf","e":"falta","m":"sin_cliente"}]}') from generate_series(3, 6) n;
select pg_temp.igual('3 nada que hacer', jsonb_array_length(public._conta_drive_whatsapp_toca('c0e20000-0000-4000-8000-0000000000e0'))::text, '0');
update public.conta_crm_cliente_dato set datos = '{"telefono":"+34600000008"}' where party_id = 'c7120000-0000-4000-8000-000000000002';
select pg_temp.igual('3 ya tiene cliente', public._conta_drive_whatsapp_toca('c0e20000-0000-4000-8000-0000000000e0')->0->>'ref', 'bitrix:6');

-- 4
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare c constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; v jsonb;
begin
  v := public.conta_drive_whatsapp_leer(c);
  perform pg_temp.igual('4 lista', jsonb_array_length(v->'lista')::text, '5');
  perform pg_temp.igual('4 cuentas', v->'cuentas'->>'falta:sin_cliente', '3');
  perform pg_temp.igual('4 siempre', public.conta_drive_whatsapp_decidir(c, 'bitrix:4', 'cliente', 'c7120000-0000-4000-8000-000000000001', true, 'Persona Inventada')->>'correos', '2');
  perform pg_temp.igual('4 cerrar', public.conta_drive_whatsapp_decidir(c, 'bitrix:3', 'cerrar')->>'correos', '1');
  perform pg_temp.falla(format('select public.conta_drive_whatsapp_decidir(%L, %L, %L, %L)', c, 'bitrix:4', 'cliente', gen_random_uuid()), 'no es de esta cuenta');
  perform pg_temp.falla(format('select public.conta_drive_whatsapp_leer(%L)', gen_random_uuid()), 'Solo un administrador');
  perform pg_temp.falla('select 1 from public.conta_drive_whatsapp', 'permission denied');
end $$;
reset role;
select pg_temp.igual('4 los dos del teléfono', pg_temp.fila('bitrix:4') || ' ' || pg_temp.fila('bitrix:5'), 'reintentar:sin_cliente:0 reintentar:sin_cliente:0');
select pg_temp.igual('4 recordado', pg_temp.quien('+34600000009')->>'party', 'c7120000-0000-4000-8000-000000000001');
select pg_temp.apuntar('bitrix:3', 'falta', 'sin_cliente');
select pg_temp.igual('4 cerrado se queda', split_part(pg_temp.fila('bitrix:3'), ':', 1), 'cerrado');
select pg_temp.apuntar('bitrix:4', 'falta', 'carpeta_dudosa', '{"party_id":"c7120000-0000-4000-8000-000000000001","carpetas":[{"id":"carpeta-inventada-1","nombre":"INVENTADO"}]}');
select pg_temp.falla($q$select public.conta_drive_whatsapp_decidir('c0e20000-0000-4000-8000-0000000000e0', 'bitrix:4', 'carpeta', p_carpeta => 'otra-carpeta-cualquiera')$q$, 'no es una de las propuestas');
select pg_temp.igual('4 carpeta', public.conta_drive_whatsapp_decidir('c0e20000-0000-4000-8000-0000000000e0', 'bitrix:4', 'carpeta', p_carpeta => 'carpeta-inventada-1')->>'correos', '1');

-- 5 · Solo la cuenta de la prueba (en staging puede haber otras encendidas; se deshace con el ROLLBACK).
update public.conta_drive_conexion set activa = false where account_id <> 'c0e20000-0000-4000-8000-0000000000e0' and activa;
insert into public.conta_crm_bitrix_copia (account_id, encendida, ultima_pasada_at, ultima_pasada) values ('c0e20000-0000-4000-8000-0000000000e0', true, now(), '{"avisos":["conversaciones de WhatsApp (canales abiertos): la clave no tiene permiso"]}')
on conflict (account_id) do update set encendida = true, ultima_pasada_at = now(), ultima_pasada = excluded.ultima_pasada, ultimo_error = null;
create temp table _waf1_aviso (asunto text, texto text) on commit drop;
create or replace function public._queue_system_alert(p_kind text, p_subject text, p_message text, p_debounce_kind text default null, p_debounce_window interval default interval '20 hours') returns void
language sql as $$ insert into pg_temp._waf1_aviso values (p_subject, p_message) $$;
select public._conta_drive_whatsapp_aviso();
select pg_temp.igual('5 cuenta lo que falta', (select asunto from _waf1_aviso), '1 mensaje de WhatsApp con documentos que no han llegado a su sitio');
select pg_temp.igual('5 sin permiso', (select (texto like '%OJO: la última copia de Bitrix24%')::text from _waf1_aviso), 'true');

-- 6
\i supabase/vuelta-atras/20270102T1000_b8ucmc_waf1_ficheros_de_whatsapp.down.sql
select pg_temp.igual('vuelta atrás', to_regclass('public.conta_drive_whatsapp')::text, null);
select 'PRUEBA WAF1: bien.' as resultado;
rollback;
