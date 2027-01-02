-- supabase/staging/sql/20270102_b8ucmc_ctl3_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba de CTL3 (20270102T1100) en una transacción con ROLLBACK, en la cuenta del núcleo (semilla K02), con datos inventados.
-- Nombra lo que usa: public.conta_drive_conexion, public.conta_drive_correo, public.conta_drive_whatsapp.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CTL3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
\i supabase/migrations/20270102T1100_b8ucmc_ctl3_resumen_del_control.sql
\i supabase/migrations/20270102T1100_b8ucmc_ctl3_resumen_del_control.sql
create function pg_temp.igual(p_que text, p_hay text, p_toca text) returns void language plpgsql as $$
begin if p_hay is distinct from p_toca then raise exception 'PRUEBA CTL3 · %: hay «%» y toca «%»', p_que, p_hay, p_toca; end if; end $$;

update public.conta_drive_conexion set activa = false;
delete from public.conta_drive_conexion where account_id = 'c0e20000-0000-4000-8000-0000000000e0';
insert into public.conta_drive_conexion (account_id, estado, activa, carpeta_madre_id, guardar_desde) values ('c0e20000-0000-4000-8000-0000000000e0', 'conectada', true, 'inventada-madre', now() - interval '10 days');

-- 1 · Con diciembre a medias hay atraso; con una pasada en marcha o la última fallida, no se insiste; puesto al día, no lo hay.
select pg_temp.igual('a medias', public._conta_drive_hay_atraso()::text, 'true');
select pg_temp.igual('se toma', public._conta_drive_guardar_tomar('c0e20000-0000-4000-8000-0000000000e0')::text, 'true');
select pg_temp.igual('no se pisa', public._conta_drive_guardar_tomar('c0e20000-0000-4000-8000-0000000000e0')::text, 'false');
select pg_temp.igual('en marcha', public._conta_drive_hay_atraso()::text, 'false');
update public.conta_drive_conexion set pasando_at = now() - interval '6 minutes' where activa;
select pg_temp.igual('a los 6 minutos aún no', public._conta_drive_guardar_tomar('c0e20000-0000-4000-8000-0000000000e0')::text, 'false');
update public.conta_drive_conexion set pasando_at = now() - interval '8 minutes' where activa;
select pg_temp.igual('colgada', public._conta_drive_hay_atraso()::text, 'true');
select pg_temp.igual('colgada, se retoma', public._conta_drive_guardar_tomar('c0e20000-0000-4000-8000-0000000000e0')::text, 'true');
update public.conta_drive_conexion set pasando_at = null, ultimo_fallo = 'Google no contesta' where activa;
select pg_temp.igual('la última falló', public._conta_drive_hay_atraso()::text, 'false');
update public.conta_drive_conexion set ultimo_fallo = null, control_entero_at = now() where activa;
select pg_temp.igual('al día', public._conta_drive_hay_atraso()::text, 'false');
select public._conta_drive_guardar_despertar();

-- 2 · Lo apartado por formato o con nombre de foto se vuelve a mirar una vez; un logo, no; lo reciente, tampoco.
insert into public.party (id, account_id, name, tax_id) values ('c7130000-0000-4000-8000-000000000001', 'c0e20000-0000-4000-8000-0000000000e0', 'Cliente Inventado Tres', 'B00000003');
create temp table b on commit drop as select gen_random_uuid() id;
insert into public.conta_crm_canal_buzon (id, account_id, user_id, correo, compartido, estado) select id, 'c0e20000-0000-4000-8000-0000000000e0', 'c0e20000-0000-4000-8000-0000000000e1', 'buzon-ctl3@ejemplo.invalid', true, 'conectada' from b;
insert into public.conta_drive_correo (buzon_id, gmail_id, account_id, momento_at, party_id, estado, motivo, adjuntos, visto_at)
select b.id, x.g, 'c0e20000-0000-4000-8000-0000000000e0', now(), 'c7130000-0000-4000-8000-000000000001', x.e, x.m, x.a::jsonb, now() - x.h from b, (values
  ('raro', 'falta', 'adjuntos', '[{"n":"x.abc","e":"falta","m":"formato"}]', interval '7 hours'),
  ('foto', 'completo', null, '[{"n":"IMG_0001.jpg","e":"logo","m":"logo"}]', interval '7 hours'),
  ('logo', 'completo', null, '[{"n":"image001.png","e":"logo","m":"logo"}]', interval '7 hours'),
  ('hoy', 'falta', 'adjuntos', '[{"n":"x.abc","e":"falta","m":"formato"}]', interval '1 hour')) x(g, e, m, a, h);
select pg_temp.igual('se vuelven a mirar', (select string_agg(x ->> 'gmail_id', ',' order by x ->> 'gmail_id') from jsonb_array_elements(public._conta_drive_control_reintentar('c0e20000-0000-4000-8000-0000000000e0', 15)) x), 'foto,raro');
select pg_temp.igual('con cola hay atraso', public._conta_drive_hay_atraso()::text, 'true');
select pg_temp.igual('resumen', (public._conta_drive_control_resumen('c0e20000-0000-4000-8000-0000000000e0', now() - interval '1 day') @> '[{"que": "falta", "motivo": "formato", "cuantos": 2}]')::text, 'true');

-- 3 · La vuelta atrás.
\i supabase/vuelta-atras/20270102T1100_b8ucmc_ctl3_resumen_del_control.down.sql
select pg_temp.igual('vuelta atrás', (to_regprocedure('public._conta_drive_hay_atraso()') is null and pg_get_functiondef('public._conta_drive_guardar_tomar(uuid)'::regprocedure) ~ '10 minutes')::text, 'true');
select 'CTL3: bien' as prueba;
rollback;
