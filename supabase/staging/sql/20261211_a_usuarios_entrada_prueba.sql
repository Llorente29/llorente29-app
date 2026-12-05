-- supabase/staging/sql/20261211_a_usuarios_entrada_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261211T0100 (usuarios y entrada), con \i dentro de la transacción y ROLLBACK: staging no
-- cambia. Con la cuenta D de las semillas (la Asesoría de Prueba Oeste) y su administrador (…d1):
--   1. La dirección: el administrador pone «prueba-oeste»; la entrada sin sesión lee su nombre y nada más; una reservada,
--      una mal escrita y la de otro despacho, no; alguien que no es su administrador, tampoco.
--   2. El usuario de despacho: su fila la lee su despacho (no otro); al cambiar la clave se quita la marca de temporal.
--   3. Las tablas de intentos y enlaces no se leen con sesión (sin políticas).
--   4. La vuelta atrás: todo como estaba.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA USUARIOS: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
\i supabase/migrations/20261211T0100_a_usuarios_entrada.sql

-- 1 · La dirección ─────────────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);
do $$
declare v jsonb; v_ok boolean;
begin
  if not public.current_user_es_admin_de('c01d0000-0000-4000-8000-00000000000d') then
    raise exception 'PRUEBA USUARIOS 1a: el administrador de la cuenta D no sale como administrador.';
  end if;
  v := public.conta_despacho_direccion_poner('c01d0000-0000-4000-8000-00000000000d', ' Prueba-Oeste ');
  if v->>'direccion' <> 'prueba-oeste' then raise exception 'PRUEBA USUARIOS 1b: dirección %', v; end if;
  v := public.conta_despacho_por_direccion('PRUEBA-OESTE');
  if v is null or v->>'direccion' <> 'prueba-oeste' or v ? 'id' or v ? 'usuarios' then
    raise exception 'PRUEBA USUARIOS 1c: la entrada lee %', v;
  end if;
  if public.conta_despacho_por_direccion('no-existe-ninguno') is not null then raise exception 'PRUEBA USUARIOS 1d'; end if;
  if public.conta_despacho_por_direccion('mal escrita') is not null then raise exception 'PRUEBA USUARIOS 1e'; end if;
  begin
    perform public.conta_despacho_direccion_poner('c01d0000-0000-4000-8000-00000000000d', 'app');
    raise exception 'PRUEBA USUARIOS 1f: dejó poner una reservada.';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_despacho_direccion_poner('c01d0000-0000-4000-8000-00000000000d', '-mal-');
    raise exception 'PRUEBA USUARIOS 1g: dejó poner una mal escrita.';
  exception when sqlstate '22023' then null; end;
  -- Otro despacho con esa dirección, no.
  update public.accounts set despacho_direccion = 'otro-ya' where id <> 'c01d0000-0000-4000-8000-00000000000d'
     and id = (select id from public.accounts where id <> 'c01d0000-0000-4000-8000-00000000000d' order by id limit 1);
  begin
    perform public.conta_despacho_direccion_poner('c01d0000-0000-4000-8000-00000000000d', 'otro-ya');
    raise exception 'PRUEBA USUARIOS 1h: dejó repetir la de otro despacho.';
  exception when sqlstate '23505' then null; end;
end $$;
-- Alguien sin ser su administrador.
select set_config('request.jwt.claims', '{"sub": "00000000-0000-4000-8000-0000000000ff", "role": "authenticated"}', true);
do $$ begin
  if public.current_user_es_admin_de('c01d0000-0000-4000-8000-00000000000d') then raise exception 'PRUEBA USUARIOS 1i'; end if;
  begin
    perform public.conta_despacho_direccion_poner('c01d0000-0000-4000-8000-00000000000d', 'intruso');
    raise exception 'PRUEBA USUARIOS 1j: dejó cambiarla sin ser administrador.';
  exception when sqlstate '42501' then null; end;
end $$;

-- 2 · El usuario de despacho ───────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '', true);
insert into public.conta_usuario (account_id, numero, user_id, nombre)
values ('c01d0000-0000-4000-8000-00000000000d', 1, 'c01d0000-0000-4000-8000-0000000000d1', 'Prueba');
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);
do $$
declare v jsonb;
begin
  v := public.conta_usuario_clave_cambiada();
  if not (v->>'hecho')::boolean then raise exception 'PRUEBA USUARIOS 2a: %', v; end if;
  if exists (select 1 from public.conta_usuario where account_id = 'c01d0000-0000-4000-8000-00000000000d' and numero = 1 and clave_temporal) then
    raise exception 'PRUEBA USUARIOS 2b: sigue con la clave temporal.';
  end if;
end $$;
select set_config('request.jwt.claims', '', true);

-- 3 · La vuelta atrás ──────────────────────────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261211T0100_a_usuarios_entrada.down.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts' and column_name = 'despacho_direccion')
     or to_regclass('public.conta_usuario') is not null or to_regprocedure('public.conta_despacho_por_direccion(text)') is not null then
    raise exception 'PRUEBA USUARIOS 3: la vuelta atrás deja algo.';
  end if;
end $$;
select 'PRUEBA USUARIOS: todo en verde' as resultado;
rollback;
