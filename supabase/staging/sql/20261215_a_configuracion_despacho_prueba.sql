-- supabase/staging/sql/20261215_a_configuracion_despacho_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261215T0100 (Configuración › Datos e imagen del despacho, E6), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. Con la cuenta D de las semillas (la Asesoría de Prueba Oeste), su
-- administrador (…d1) y su empresa (…d2):
--   1. Las columnas nuevas, con lo de fábrica: fecha y hora sí, usuario y filas alternas no; nada más cambia.
--   2. El administrador guarda los datos y la imagen; el NIF y el correo se limpian; cada dato que no vale dice por qué.
--      El correo y el teléfono van a los de contacto (contacto_*): los de cobro (billing_*) no cambian (Julio, 08/12).
--   3. La empresa del despacho tiene que ser de la cuenta: la de otra cuenta, no.
--   4. El logotipo: solo una URL pública de account-logos de su carpeta; con null se quita.
--   5. Quien no es su administrador no cambia nada.
--   6. La 0101 (la empresa del despacho de QBO): en staging QBO no está, así que no cambia ninguna fila.
--   7. Las dos vueltas atrás (primero la 0101): todo como estaba.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA CONFIGURACIÓN: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
create temp table _antes on commit drop as select id, name, legal_name, cif, billing_email, billing_phone, logo_url from public.accounts;
\i supabase/migrations/20261215T0100_a_configuracion_despacho.sql

-- 1 · Lo de fábrica ────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare v_n int;
begin
  select count(*) into v_n from public.accounts
   where despacho_empresa_id is not null or despacho_color_principal is not null or despacho_color_acento is not null or despacho_pie is not null
      or not despacho_listado_fecha or not despacho_listado_hora or despacho_listado_usuario or despacho_listado_filas_alternas;
  if v_n <> 0 then raise exception 'PRUEBA CONFIGURACIÓN 1a: % cuentas no están con lo de fábrica.', v_n; end if;
  select count(*) into v_n from public.accounts a join _antes b using (id)
   where (a.name, a.legal_name, a.cif, a.billing_email, a.billing_phone, a.logo_url) is distinct from (b.name, b.legal_name, b.cif, b.billing_email, b.billing_phone, b.logo_url);
  if v_n <> 0 then raise exception 'PRUEBA CONFIGURACIÓN 1b: la migración ha cambiado % cuentas.', v_n; end if;
end $$;

-- Un correo y un teléfono de cobro inventados en la cuenta D (dentro del ROLLBACK), para ver que guardar no los toca.
update public.accounts set billing_email = 'cobro@ejemplo.es', billing_phone = '600 00 00 00' where id = 'c01d0000-0000-4000-8000-00000000000d';
create temp table _cobro on commit drop as select billing_email, billing_phone from public.accounts where id = 'c01d0000-0000-4000-8000-00000000000d';
grant select on _cobro to authenticated;

-- 2 · El administrador guarda (como usuario: authenticated, con su sesión) ──────────────────────────────────────────────
-- La empresa de otra cuenta (para el 3), leída antes, como superusuario: como usuario, la RLS no la deja ver.
select set_config('prueba.otra_empresa', (select id::text from public.company where account_id <> 'c01d0000-0000-4000-8000-00000000000d' order by id limit 1), true);
select set_config('request.jwt.claims', '{"sub": "c01d0000-0000-4000-8000-0000000000d1", "role": "authenticated"}', true);
set local role authenticated;
do $$
declare
  c constant uuid := 'c01d0000-0000-4000-8000-00000000000d';
  v jsonb; a record;
  malos jsonb[] := array[
    '{"nombre": "  "}', '{"nombre": "X", "nif": "B1234"}', '{"nombre": "X", "correo": "no-es-correo"}',
    '{"nombre": "X", "telefono": "91 abc"}', '{"nombre": "X", "color_principal": "azul"}', '{"nombre": "X", "color_acento": "#12345"}'
  ]::jsonb[];
  m jsonb;
begin
  v := public.conta_despacho_datos_poner(c, jsonb_build_object(
    'nombre', ' Asesoría Oeste ', 'razon_social', 'Asesoría de Prueba Oeste, S.L.', 'nif', 'b-1234 5682', 'correo', ' Contacto@Ejemplo.ES ',
    'telefono', '910 00 00 00', 'empresa', 'c01d0000-0000-4000-8000-0000000000d2', 'color_principal', '#0B4F7C', 'color_acento', '#12bfae',
    'pie', 'Asesoría Oeste · Madrid', 'listado_fecha', true, 'listado_hora', false, 'listado_usuario', true, 'listado_filas_alternas', true));
  if v->>'texto' is null then raise exception 'PRUEBA CONFIGURACIÓN 2a: %', v; end if;
  select * into a from public.accounts where id = c;
  if exists (select 1 from _cobro b where (b.billing_email, b.billing_phone) is distinct from (a.billing_email, a.billing_phone)) then
    raise exception 'PRUEBA CONFIGURACIÓN 2b0: ha tocado el correo o el teléfono de cobro.';
  end if;
  if (a.name, a.legal_name, a.cif, a.contacto_email, a.contacto_telefono, a.despacho_empresa_id::text, a.despacho_color_principal, a.despacho_color_acento, a.despacho_pie)
     is distinct from ('Asesoría Oeste', 'Asesoría de Prueba Oeste, S.L.', 'B12345682', 'contacto@ejemplo.es', '910 00 00 00', 'c01d0000-0000-4000-8000-0000000000d2', '#0b4f7c', '#12bfae', 'Asesoría Oeste · Madrid')
     or not a.despacho_listado_fecha or a.despacho_listado_hora or not a.despacho_listado_usuario or not a.despacho_listado_filas_alternas then
    raise exception 'PRUEBA CONFIGURACIÓN 2b: quedó %', row_to_json(a);
  end if;
  foreach m in array malos loop
    begin
      perform public.conta_despacho_datos_poner(c, m);
      raise exception 'PRUEBA CONFIGURACIÓN 2c: dejó guardar %', m;
    exception when sqlstate '22023' then null; end;
  end loop;
  -- Las casillas que no se mandan se quedan como estaban; lo demás se vacía si viene vacío.
  perform public.conta_despacho_datos_poner(c, '{"nombre": "Asesoría Oeste"}');
  select * into a from public.accounts where id = c;
  if a.legal_name is not null or a.despacho_empresa_id is not null or a.despacho_pie is not null or a.despacho_listado_hora or not a.despacho_listado_usuario then
    raise exception 'PRUEBA CONFIGURACIÓN 2d: quedó %', row_to_json(a);
  end if;

  -- 3 · La empresa de otra cuenta, no.
  begin
    perform public.conta_despacho_datos_poner(c, jsonb_build_object('nombre', 'X', 'empresa', current_setting('prueba.otra_empresa')));
    raise exception 'PRUEBA CONFIGURACIÓN 3: dejó poner la empresa de otra cuenta.';
  exception when sqlstate '22023' then null; end;

  -- 4 · El logotipo.
  v := public.conta_despacho_logo_poner(c, 'https://x.supabase.co/storage/v1/object/public/account-logos/' || c || '/despacho-ab.png');
  if (select logo_url from public.accounts where id = c) is distinct from v->>'logo' or v->>'logo' is null then raise exception 'PRUEBA CONFIGURACIÓN 4a: %', v; end if;
  begin
    perform public.conta_despacho_logo_poner(c, 'https://x.supabase.co/storage/v1/object/public/account-logos/c01a0000-0000-4000-8000-00000000000a/x.png');
    raise exception 'PRUEBA CONFIGURACIÓN 4b: dejó poner el logotipo de otra carpeta.';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.conta_despacho_logo_poner(c, 'https://otra.web/logo.png');
    raise exception 'PRUEBA CONFIGURACIÓN 4c: dejó poner un logotipo de fuera.';
  exception when sqlstate '22023' then null; end;
  perform public.conta_despacho_logo_poner(c, null);
  if (select logo_url from public.accounts where id = c) is not null then raise exception 'PRUEBA CONFIGURACIÓN 4d: no se quitó.'; end if;
end $$;

-- 5 · Quien no es su administrador ─────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims', '{"sub": "c01a0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
do $$
begin
  begin
    perform public.conta_despacho_datos_poner('c01d0000-0000-4000-8000-00000000000d', '{"nombre": "Otro"}');
    raise exception 'PRUEBA CONFIGURACIÓN 5a: dejó cambiar los datos a quien no es su administrador.';
  exception when sqlstate '42501' then null; end;
  begin
    perform public.conta_despacho_logo_poner('c01d0000-0000-4000-8000-00000000000d', null);
    raise exception 'PRUEBA CONFIGURACIÓN 5b: dejó cambiar el logotipo a quien no es su administrador.';
  exception when sqlstate '42501' then null; end;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

-- 6 · La 0101: en staging no está QBO, no cambia nada ──────────────────────────────────────────────────────────────────
create temp table _antes_0101 on commit drop as select id, despacho_empresa_id from public.accounts;
\i supabase/migrations/20261215T0101_a_qbo_empresa_del_despacho.sql
do $$
begin
  if exists (select 1 from public.accounts a join _antes_0101 b using (id) where a.despacho_empresa_id is distinct from b.despacho_empresa_id) then
    raise exception 'PRUEBA CONFIGURACIÓN 6: la 0101 ha cambiado una cuenta que no es la de QBO.';
  end if;
end $$;

-- 7 · Las vueltas atrás (primero la 0101) ───────────────────────────────────────────────────────────────────────────────
\i supabase/vuelta-atras/20261215T0101_a_qbo_empresa_del_despacho.down.sql
\i supabase/vuelta-atras/20261215T0100_a_configuracion_despacho.down.sql
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'accounts'
              and column_name in ('contacto_email', 'contacto_telefono', 'despacho_empresa_id', 'despacho_color_principal', 'despacho_color_acento', 'despacho_pie',
                                  'despacho_listado_fecha', 'despacho_listado_hora', 'despacho_listado_usuario', 'despacho_listado_filas_alternas')) then
    raise exception 'PRUEBA CONFIGURACIÓN 7a: quedan columnas.';
  end if;
  if exists (select 1 from pg_proc where proname in ('conta_despacho_datos_poner', 'conta_despacho_logo_poner')) then
    raise exception 'PRUEBA CONFIGURACIÓN 7b: quedan funciones.';
  end if;
end $$;
select 'PRUEBA CONFIGURACIÓN: todo bien' as resultado;
rollback;
