-- supabase/staging/sql/20261201_p01f_permiso_facturacion_prueba.sql
--
-- SOLO STAGING. Prueba del P01f (0700, 0710 y 0720): el permiso «Facturación y
-- cobros». Todo en una transacción con ROLLBACK. Nombra lo que cambia:
-- public.user_profiles, public.current_user_account_ids,
-- public._conta_pago_de_la_cuenta, public.current_user_ve_laboral y
-- public._conta_gestoria_puede.
--
-- En la gestoría del núcleo (semilla K02), con personas inventadas (T11):
--   0. El administrador del núcleo, ANTES: lo que ve (su cuenta, sus asientos,
--      sus movimientos del banco). Se guarda para compararlo al final.
--   1. Una persona con «Facturación y cobros» en esa cuenta, fuera de su zona:
--      no ve su cuenta (current_user_account_ids vacío, belongs_to_account no),
--      y en CADA tabla con RLS de la base que lleva account_id o company_id,
--      salvo las de su lista, ve CERO filas. Ni lo laboral ni los pagos.
--   2. La puerta (conta_antes_de_cada_peticion), con la ruta de cada petición:
--      CADA función de la base que puede llamar «authenticated» y no está en la
--      lista, 403 (42501). Escribir en una tabla por la API, 403. Leer CADA
--      tabla sin RLS, 403. Leer una con RLS pasa la puerta sin marca: decide la
--      RLS, y el paso 1 dice que fuera de la lista son cero filas.
--   3. Dentro de una función de la lista (la marca de la puerta): ve su
--      cuenta, y _conta_gestoria_puede la deja revisar en su empresa; las de
--      bancos y de impuestos siguen fuera (la puerta no deja llamarlas).
--   4. Nadie se cambia su propio permiso: ni ella ni un encargado se ponen
--      'admin'. El administrador sí cambia el de otra persona.
--   5. El administrador, DESPUÉS: lo mismo que en el 0, cifra a cifra.
--   6. Las personas de siempre pasan la puerta sin que les toque: el
--      administrador, con una función cualquiera, y sin sesión.
--   7. La vuelta atrás de las tres, byte a byte (con el respaldo de la 0710).

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA P01f: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_antes_de_cada_peticion()') is null or to_regclass('public.conta_permiso_recurso') is null then
    raise exception 'PRUEBA P01f · 0: falta la 20261201T0700 (la lista y la puerta).';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'valid_role' and pg_get_constraintdef(oid) like '%facturacion%') then
    raise exception 'PRUEBA P01f · 0: falta la 20261201T0710 (user_profiles no admite «facturacion»).';
  end if;
end $$;
set local statement_timeout = '300s';

create temp table p01f_antes (que text primary key, n bigint) on commit drop;
create temp table p01f_fuera (tabla text primary key, filas bigint) on commit drop;
-- La lista, copiada: authenticated no la lee (la lee la puerta, con su dueño).
create temp table p01f_lista on commit drop as select tipo, recurso from public.conta_permiso_recurso where permiso = 'facturacion';
grant all on p01f_antes, p01f_fuera, p01f_lista to authenticated;

-- Las personas: F (facturación) y M (encargado), en la cuenta del núcleo.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  f constant uuid := 'c0f01f00-0000-4000-8000-0000000000f1'; m constant uuid := 'c0f01f00-0000-4000-8000-0000000000f2';
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', f, 'authenticated', 'authenticated', 'facturacion@p01f-prueba.test',
          extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''),
         ('00000000-0000-0000-0000-000000000000', m, 'authenticated', 'authenticated', 'encargado@p01f-prueba.test',
          extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into public.user_profiles (user_id, account_id, role, active, display_name, terms_accepted_at, welcome_completed_at) values
    (f, a, 'facturacion', true, 'Persona de Prueba P01f', now(), now()),
    (m, a, 'manager', true, 'Encargado de Prueba P01f', now(), now());
end $$;

-- 0. El administrador, antes.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
begin
  insert into p01f_antes values
    ('cuentas', cardinality(public.current_user_account_ids())),
    ('pertenece', public.belongs_to_account(a)::int),
    ('asientos', (select count(*) from public.journal_entry where account_id = a)),
    ('lineas', (select count(*) from public.journal_line where account_id = a)),
    ('banco', (select count(*) from public.bank_movement where account_id = a)),
    ('laboral', public.current_user_ve_laboral(a)::int),
    ('pago', public._conta_pago_de_la_cuenta(a)::int);
  if (select n from p01f_antes where que = 'asientos') = 0 or (select n from p01f_antes where que = 'banco') = 0 then
    raise exception 'PRUEBA P01f · 0: el núcleo no tiene asientos o movimientos del banco (semilla K02): la prueba no probaría nada.';
  end if;
  if public.current_user_es_facturacion() then raise exception 'PRUEBA P01f · 0: el administrador sale con «Facturación y cobros».'; end if;
end $$;
reset role;

-- 1. F, fuera de su zona: cada tabla con RLS de la cuenta, cero filas.
select set_config('request.jwt.claims', '{"sub":"c0f01f00-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
select set_config('folvy.cuenta_activa', '', true);
select set_config('folvy.rol_activa', '', true);
set local role authenticated;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; r record; n bigint; v_tablas int := 0;
begin
  if not public.current_user_es_facturacion() then raise exception 'PRUEBA P01f · 1: F no sale con «Facturación y cobros».'; end if;
  if public.current_user_rol_en_activa() is distinct from 'facturacion' then raise exception 'PRUEBA P01f · 1: su permiso en la abierta no es facturacion.'; end if;
  if cardinality(public.current_user_account_ids()) <> 0 then raise exception 'PRUEBA P01f · 1: F ve su cuenta fuera de la zona (current_user_account_ids).'; end if;
  if public.belongs_to_account(a) then raise exception 'PRUEBA P01f · 1: belongs_to_account le dice que sí.'; end if;
  if public.current_user_ve_laboral(a) then raise exception 'PRUEBA P01f · 1: ve lo laboral.'; end if;
  if public._conta_pago_de_la_cuenta(a) then raise exception 'PRUEBA P01f · 1: entra en los pagos.'; end if;
  if public.current_user_is_admin_or_manager_of(a) or public.current_user_is_admin_of(a) or public.current_user_is_office() then
    raise exception 'PRUEBA P01f · 1: sale como administrador o encargado.';
  end if;
  for r in
    select c.relname, exists (select 1 from pg_attribute t where t.attrelid = c.oid and t.attname = 'account_id' and not t.attisdropped) con_cuenta
      from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relrowsecurity
       and has_table_privilege('authenticated', c.oid, 'select')
       and exists (select 1 from pg_attribute t where t.attrelid = c.oid and t.attname in ('account_id', 'company_id') and not t.attisdropped)
       and not exists (select 1 from p01f_lista x where x.tipo = 'tabla' and x.recurso = c.relname)
     order by c.relname
  loop
    v_tablas := v_tablas + 1;
    begin
      -- Las filas de SU cuenta (las de plantilla, sin cuenta, son de todos).
      if r.con_cuenta then
        execute format('select count(*) from public.%I where account_id = $1', r.relname) into n using a;
      else
        execute format('select count(*) from public.%I where company_id in (select id from public.company where account_id = $1)', r.relname) into n using a;
      end if;
    exception when insufficient_privilege then n := 0;
    end;
    if n > 0 then insert into p01f_fuera values (r.relname, n); end if;
  end loop;
  if exists (select 1 from p01f_fuera) then
    raise exception 'PRUEBA P01f · 1: F lee filas fuera de su lista: %', (select string_agg(tabla || ' (' || filas || ')', ', ') from p01f_fuera);
  end if;
  if v_tablas < 100 then raise exception 'PRUEBA P01f · 1: solo se han mirado % tablas: la consulta no mide lo que dice.', v_tablas; end if;
  raise notice 'PRUEBA P01f · 1: % tablas con RLS de la cuenta, cero filas para F.', v_tablas;
  -- Las de su lista, sí (la regla 31: a los dos lados).
  if (select count(*) from public.company where account_id = a) = 0 then raise exception 'PRUEBA P01f · 1: F no ve sus sociedades.'; end if;
  if (select count(*) from public.accounts where id = a) <> 1 then raise exception 'PRUEBA P01f · 1: F no ve su empresa.'; end if;
end $$;

-- 2. La puerta.
do $$
declare r record; v_n int := 0; v_fallos text[] := '{}';
begin
  -- Cada función que puede llamar authenticated y no está en la lista.
  for r in
    select distinct p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
       and has_function_privilege('authenticated', p.oid, 'execute')
       and not exists (select 1 from p01f_lista x where x.tipo = 'rpc' and x.recurso = p.proname)
  loop
    v_n := v_n + 1;
    perform set_config('request.path', '/rpc/' || r.proname, true);
    perform set_config('request.method', 'POST', true);
    begin
      perform public.conta_antes_de_cada_peticion();
      v_fallos := v_fallos || r.proname;
    exception when insufficient_privilege then null;
    end;
  end loop;
  if cardinality(v_fallos) > 0 then raise exception 'PRUEBA P01f · 2: la puerta deja pasar a F: %', array_to_string(v_fallos[1:20], ', '); end if;
  if v_n < 500 then raise exception 'PRUEBA P01f · 2: solo % funciones: la consulta no mide lo que dice.', v_n; end if;
  raise notice 'PRUEBA P01f · 2: % funciones fuera de la lista, todas 403 para F.', v_n;
  if coalesce(current_setting('folvy.zona', true), '') <> '' then raise exception 'PRUEBA P01f · 2: una petición rechazada dejó la marca.'; end if;
  -- Por su nombre, las que pide el encargo: asientos, nóminas, bancos, impuestos.
  foreach r.proname in array array['conta_cifras_del_banco', 'conta_saldos_cuentas', 'bank_validar', 'conta_impuesto_303_calcular',
                                    'lab_ficha', 'empleados_datos_privados', 'journal_entry_canonico', 'conta_qbo_emision_pedir', 'conta_envio_facturas_encender'] loop
    perform set_config('request.path', '/rpc/' || r.proname, true);
    begin
      perform public.conta_antes_de_cada_peticion();
      raise exception 'PRUEBA P01f · 2: la puerta deja llamar a %.', r.proname;
    exception when insufficient_privilege then null;
    end;
  end loop;
  -- Las tablas: escribir nunca; leer fuera de la lista o sin RLS, no; leer de la lista, sí.
  foreach r.proname in array array['PATCH:user_profiles', 'POST:customer_invoice', 'DELETE:party', 'PATCH:journal_entry', 'POST:bank_movement',
                                    'GET:conta_s01q_tienda_antes', 'GET:_backup_20260906_modifier_recipe_impact', 'GET:no_existe'] loop
    perform set_config('request.method', split_part(r.proname, ':', 1), true);
    perform set_config('request.path', '/' || split_part(r.proname, ':', 2), true);
    begin
      perform public.conta_antes_de_cada_peticion();
      raise exception 'PRUEBA P01f · 2: la puerta deja %.', r.proname;
    exception when insufficient_privilege then null;
    end;
  end loop;
  -- Cada tabla sin RLS que «authenticated» podría leer: 403.
  for r in select c.relname as proname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
                and not c.relrowsecurity and has_table_privilege('authenticated', c.oid, 'select') loop
    perform set_config('request.method', 'GET', true);
    perform set_config('request.path', '/' || r.proname, true);
    begin
      perform public.conta_antes_de_cada_peticion();
      raise exception 'PRUEBA P01f · 2: la puerta deja leer % (sin RLS).', r.proname;
    exception when insufficient_privilege then null;
    end;
  end loop;
  -- Leer una tabla con RLS pasa la puerta (decide la RLS: el paso 1), sin poner la marca.
  foreach r.proname in array array['customer_invoice', 'journal_entry', 'bank_movement'] loop
    perform set_config('request.method', 'GET', true);
    perform set_config('request.path', '/' || r.proname, true);
    perform public.conta_antes_de_cada_peticion();
    if coalesce(current_setting('folvy.zona', true), '') <> '' then raise exception 'PRUEBA P01f · 2: leer % pone la marca (no debe).', r.proname; end if;
  end loop;
end $$;

-- 3. Dentro de una función de la lista.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; g constant uuid := 'c0e20000-0000-4000-8000-0000000000e3'; v jsonb;
begin
  perform set_config('request.method', 'POST', true);
  perform set_config('request.path', '/rpc/conta_pantalla_clientes', true);
  perform public.conta_antes_de_cada_peticion();
  if current_setting('folvy.zona', true) <> 'facturacion' then raise exception 'PRUEBA P01f · 3: la puerta no marca la zona.'; end if;
  if not public.belongs_to_account(a) then raise exception 'PRUEBA P01f · 3: dentro de la zona no ve su cuenta.'; end if;
  v := public.conta_pantalla_clientes(a);
  if v is null then raise exception 'PRUEBA P01f · 3: conta_pantalla_clientes no devuelve nada.'; end if;
  -- Revisar una factura: pasa el permiso (lo que falle después es de los datos, nunca 42501).
  begin
    perform public.conta_factura_revisar(g, date '2026-11-01', 'X', 1, 10, 'bien', null);
  exception when insufficient_privilege then raise exception 'PRUEBA P01f · 3: conta_factura_revisar le dice que no tiene permiso.';
            when others then null;
  end;
  -- Ni dentro de la zona es encargada ni administradora.
  if public.current_user_is_admin_or_manager_of(a) then raise exception 'PRUEBA P01f · 3: dentro de la zona sale como encargada.'; end if;
  perform set_config('folvy.zona', '', true);
  if public.belongs_to_account(a) then raise exception 'PRUEBA P01f · 3: sin la marca sigue viendo su cuenta.'; end if;
  begin
    perform public.conta_factura_revisar(g, date '2026-11-01', 'X', 1, 10, 'bien', null);
    raise exception 'PRUEBA P01f · 3: fuera de la zona la deja revisar.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. Nadie se cambia su propio permiso.
do $$
declare f constant uuid := 'c0f01f00-0000-4000-8000-0000000000f1';
begin
  begin
    update public.user_profiles set role = 'admin' where user_id = f;
    raise exception 'PRUEBA P01f · 4: F se ha puesto administradora.';
  exception when insufficient_privilege then null;
  end;
  update public.user_profiles set display_name = 'Persona de Prueba P01f bis' where user_id = f;
  if not found then raise exception 'PRUEBA P01f · 4: F ya no puede cambiar su nombre.'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"c0f01f00-0000-4000-8000-0000000000f2","role":"authenticated"}', true);
select set_config('folvy.cuenta_activa', '', true);
select set_config('folvy.rol_activa', '', true);
set local role authenticated;
do $$
declare m constant uuid := 'c0f01f00-0000-4000-8000-0000000000f2';
begin
  begin
    update public.user_profiles set role = 'admin' where user_id = m;
    raise exception 'PRUEBA P01f · 4: un encargado se ha puesto administrador.';
  exception when insufficient_privilege then null;
  end;
  -- El encargado pasa la puerta sin que le toque.
  perform set_config('request.path', '/rpc/conta_cifras_del_banco', true);
  perform public.conta_antes_de_cada_peticion();
end $$;
reset role;

-- 5 y 6. El administrador, después: lo mismo que antes; cambia el permiso de otra persona; pasa la puerta.
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
select set_config('folvy.cuenta_activa', '', true);
select set_config('folvy.rol_activa', '', true);
set local role authenticated;
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; m constant uuid := 'c0f01f00-0000-4000-8000-0000000000f2'; d text;
begin
  select string_agg(format('%s: %s → %s', x.que, x.n, y.n), ', ') into d
    from p01f_antes x
    join (values ('cuentas', cardinality(public.current_user_account_ids())::bigint),
                 ('pertenece', public.belongs_to_account(a)::int::bigint),
                 ('asientos', (select count(*) from public.journal_entry where account_id = a)),
                 ('lineas', (select count(*) from public.journal_line where account_id = a)),
                 ('banco', (select count(*) from public.bank_movement where account_id = a)),
                 ('laboral', public.current_user_ve_laboral(a)::int::bigint),
                 ('pago', public._conta_pago_de_la_cuenta(a)::int::bigint)) y(que, n) on y.que = x.que
   where x.n is distinct from y.n;
  if d is not null then raise exception 'PRUEBA P01f · 5: al administrador le cambia lo que ve: %', d; end if;
  update public.user_profiles set role = 'facturacion' where user_id = m and account_id = a;
  if not found then raise exception 'PRUEBA P01f · 5: el administrador no puede cambiar el permiso de otra persona.'; end if;
  perform set_config('request.path', '/rpc/conta_cifras_del_banco', true);
  perform public.conta_antes_de_cada_peticion();
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  perform set_config('request.path', '/rpc/conta_cifras_del_banco', true);
  perform public.conta_antes_de_cada_peticion();   -- sin sesión: sale sin mirar
end $$;

-- 7. La vuelta atrás (de la 0720 a la 0700), sobre lo de esta prueba: antes, fuera las dos personas con el
--    permiso (la de la 0710 para si alguien lo tiene). Después: las cuatro funciones como las guardó el
--    respaldo, sin disparador, sin políticas p01f_lee, el CHECK de antes y la API sin puerta.
delete from public.user_profiles where user_id in ('c0f01f00-0000-4000-8000-0000000000f1', 'c0f01f00-0000-4000-8000-0000000000f2');
create temp table p01f_respaldo on commit drop as
  select firma, huella from public.funcion_respaldo where migracion = '20261201T0710_p01f_permiso_facturacion_cierra';
\i supabase/vuelta-atras/20261201T0720_p01f_puerta_de_la_api.down.sql
\i supabase/vuelta-atras/20261201T0710_p01f_permiso_facturacion_cierra.down.sql
\i supabase/vuelta-atras/20261201T0700_p01f_permiso_facturacion_anade.down.sql
do $$
declare d text;
begin
  if (select count(*) from p01f_respaldo) <> 4 then raise exception 'PRUEBA P01f · 7: el respaldo no tenía las cuatro funciones.'; end if;
  select string_agg(r.firma, ', ') into d from p01f_respaldo r
   where r.huella is distinct from (select md5(pg_get_functiondef(to_regprocedure(r.firma))));
  if d is not null then raise exception 'PRUEBA P01f · 7: la vuelta atrás no deja byte a byte: %', d; end if;
  if exists (select 1 from pg_policies where policyname = 'p01f_lee') or exists (select 1 from pg_trigger where tgname = 'p01f_perfil_guardado')
     or to_regclass('public.conta_permiso_recurso') is not null or to_regprocedure('public.conta_antes_de_cada_peticion()') is not null then
    raise exception 'PRUEBA P01f · 7: la vuelta atrás deja políticas, el disparador, la lista o la puerta.';
  end if;
  if exists (select 1 from pg_constraint where conname = 'valid_role' and pg_get_constraintdef(oid) like '%facturacion%') then
    raise exception 'PRUEBA P01f · 7: el CHECK sigue admitiendo facturacion.';
  end if;
  if exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole, unnest(s.setconfig) x
              where r.rolname = 'authenticator' and x like 'pgrst.db_pre_request=%') then
    raise exception 'PRUEBA P01f · 7: la API sigue con la puerta.';
  end if;
  raise notice 'PRUEBA P01f · 7: la vuelta atrás, byte a byte. Todo en verde.';
end $$;

rollback;
