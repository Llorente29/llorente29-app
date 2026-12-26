-- supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
--
-- SOLO STAGING. Prueba de 20261226T1400_ek8c0r_permiso_una_vez (que el ensayo pone delante en la misma sesión). En una transacción con ROLLBACK: staging
-- no cambia. Va deprisa a propósito: la migración tiene cogidas las tablas hasta el ROLLBACK, y mientras tanto las e2e de los demás esperan.
--   a. cada tabla tiene su política nueva, con la misma orden y los mismos roles, y su account_id no puede ir vacío ni ser de una cuenta que no existe;
--   b. la condición nueva dice lo mismo que la de antes (belongs_to_account) para cada usuario y CADA cuenta: el permiso solo depende de la cuenta de la
--      fila, así que cada uno ve las mismas filas. Con el superadmin, y sin sesión (anon);
--   c. entrando como usuario, nadie ve en ninguna tabla una fila de otra cuenta, y ve las suyas; y en supplier_invoice no escribe en la cuenta de otro;
--   d. la vuelta atrás las deja como estaban.
-- Fila a fila, con la política de antes y con la nueva, se comparó en local (809.424 filas): en staging la de antes pasa de 3 minutos.
-- Tablas: bank_activity_log, bank_match, bank_match_item, bank_movement, compliance_document, conta_cegid_cliente, conta_cegid_factura, conta_estimacion_emitida, conta_estimacion_linea, conta_factura_envio, conta_gc_cobro, conta_gc_cobro_factura, conta_recibo, customer_invoice_event, customer_invoice_line, customer_invoice_suplido, external_send, journal_entry_document, supplier, supplier_invoice, supplier_invoice_auto, supplier_invoice_change, supplier_invoice_expense, supplier_invoice_line, supplier_invoice_payment, supplier_invoice_receipt, supplier_invoice_tax.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PERMISO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '60s';

create function pg_temp.tablas() returns text[] language sql as $f$ select array[
    'bank_activity_log',
    'bank_match',
    'bank_match_item',
    'bank_movement',
    'compliance_document',
    'conta_cegid_cliente',
    'conta_cegid_factura',
    'conta_estimacion_emitida',
    'conta_estimacion_linea',
    'conta_factura_envio',
    'conta_gc_cobro',
    'conta_gc_cobro_factura',
    'conta_recibo',
    'customer_invoice_event',
    'customer_invoice_line',
    'customer_invoice_suplido',
    'external_send',
    'journal_entry_document',
    'supplier',
    'supplier_invoice',
    'supplier_invoice_auto',
    'supplier_invoice_change',
    'supplier_invoice_expense',
    'supplier_invoice_line',
    'supplier_invoice_payment',
    'supplier_invoice_receipt',
    'supplier_invoice_tax'] $f$;

-- a · Las políticas y la columna.
do $$ declare v text; begin
  select string_agg(t, ', ') into v from unnest(pg_temp.tablas()) t
   where (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t and p.permissive = 'PERMISSIVE' and p.cmd in ('SELECT', 'ALL')
            and p.qual ~ 'SELECT current_user_account_ids\(\)' and (p.cmd = 'SELECT' or p.with_check = p.qual)
            and p.roles <@ array['public', 'authenticated']::name[]) <> 1;
  if v is not null then raise exception 'PRUEBA PERMISO: sin su política nueva: %', v; end if;
  select string_agg(t, ', ') into v from unnest(pg_temp.tablas()) t
   where not exists (select 1 from pg_attribute a where a.attrelid = ('public.' || t)::regclass and a.attname = 'account_id' and a.attnotnull)
     and t not in ('supplier_invoice_line', 'supplier_invoice_receipt');   -- la cuenta de estas dos es la de su factura
  if v is not null then raise exception 'PRUEBA PERMISO: account_id puede ir vacío en: %', v; end if;
end $$;

create temp table usuarios on commit drop as
  select null::uuid id, 'nadie' que, null::uuid cuenta
  union all (select p.user_id, 'superadmin', null from public.platform_admins p where p.active limit 2)
  union all (select distinct on (p.account_id, p.role) p.user_id, 'persona', p.account_id from public.user_profiles p
              where p.active and p.account_id is not null and not exists (select 1 from public.platform_admins a where a.user_id = p.user_id and a.active)
              order by p.account_id, p.role, p.user_id limit 20);

create function pg_temp.entrar(p_id uuid) returns void language sql as $f$
  select set_config('folvy.cuenta_activa', '', true),
         set_config('request.jwt.claims', case when p_id is null then '{"role":"anon"}' else json_build_object('sub', p_id, 'role', 'authenticated')::text end, true) $f$;

-- b · La de antes y la nueva, para cada usuario y cada cuenta.
do $$ declare u record; v_mal int; v_n int := 0; v_si int := 0; v_k int; begin
  for u in select * from usuarios loop
    perform pg_temp.entrar(u.id);
    select count(*) filter (where public.belongs_to_account(a.id) is distinct from (a.id = any ((select public.current_user_account_ids())::uuid[]))),
           count(*) filter (where public.belongs_to_account(a.id)) into v_mal, v_k from public.accounts a;
    if v_mal > 0 then raise exception 'PRUEBA PERMISO: para % (%), la condición nueva no dice lo mismo en % cuentas.', u.que, u.id, v_mal; end if;
    if u.que = 'nadie' and v_k > 0 then raise exception 'PRUEBA PERMISO: sin sesión se ven % cuentas.', v_k; end if;
    if u.que = 'superadmin' and v_k <> (select count(*) from public.accounts) then raise exception 'PRUEBA PERMISO: el superadmin no ve todas las cuentas.'; end if;
    v_n := v_n + 1; v_si := v_si + v_k;
  end loop;
  if v_n < 3 or v_si = 0 then raise exception 'PRUEBA PERMISO: % usuarios y % cuentas suyas: no se ha comparado nada.', v_n, v_si; end if;
  raise notice 'PRUEBA PERMISO: % usuarios, cada uno con las mismas cuentas que antes.', v_n;
end $$;

-- c · Entrando como persona: ni una fila de otra cuenta, y las suyas sí.
do $$ declare u record; t text; v_otras bigint; v_suyas bigint; v_total bigint := 0; v_otra uuid; v_ok boolean; begin
  -- Los de cuentas que tienen filas: en staging las primeras por orden son cuentas de prueba vacías, y no probarían nada.
  for u in select distinct on (p.account_id) p.user_id id from public.user_profiles p
            where p.active and exists (select 1 from public.supplier_invoice f where f.account_id = p.account_id)
              and not exists (select 1 from public.platform_admins a where a.user_id = p.user_id and a.active)
            order by p.account_id, p.user_id limit 4 loop
    perform pg_temp.entrar(u.id);
    set local role authenticated;
    foreach t in array pg_temp.tablas() loop
      continue when t in ('supplier_invoice_line', 'supplier_invoice_receipt');
      execute format('select count(*) filter (where account_id <> all (public.current_user_account_ids())), count(*) from (select account_id from public.%I limit 2000) x', t) into v_otras, v_suyas;
      if v_otras > 0 then raise exception 'PRUEBA PERMISO: en % se ven % filas de otra cuenta.', t, v_otras; end if;
      v_total := v_total + v_suyas;
    end loop;
    reset role;
  end loop;
  if v_total = 0 then raise exception 'PRUEBA PERMISO: nadie ve ni una fila suya, y hay % facturas recibidas.', (select count(*) from public.supplier_invoice); end if;
  select * into u from usuarios where que = 'persona' limit 1;
  perform pg_temp.entrar(u.id);
  select a.id into v_otra from public.accounts a where a.id <> all (public.current_user_account_ids()) limit 1;
  set local role authenticated;
  begin
    insert into public.supplier_invoice (account_id) values (v_otra); v_ok := true;
  exception when insufficient_privilege then v_ok := false; when others then v_ok := true;
  end;
  reset role;
  if v_ok then raise exception 'PRUEBA PERMISO: supplier_invoice deja escribir en la cuenta de otro (o falla por otra cosa).'; end if;
  raise notice 'PRUEBA PERMISO: % filas vistas, todas de su cuenta.', v_total;
end $$;

-- d · La vuelta atrás.
\i supabase/vuelta-atras/20261226T1400_ek8c0r_permiso_una_vez.down.sql
do $$ declare v text; begin
  select string_agg(tablename, ', ') into v from pg_policies
   where schemaname = 'public' and tablename = any (pg_temp.tablas()) and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL') and qual ~ 'SELECT current_user_account_ids';
  if v is not null then raise exception 'PRUEBA PERMISO: la vuelta atrás no deja como estaban: %', v; end if;
  raise notice 'PRUEBA PERMISO: bien.';
end $$;
rollback;
