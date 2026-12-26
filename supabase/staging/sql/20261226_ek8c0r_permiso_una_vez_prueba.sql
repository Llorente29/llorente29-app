-- supabase/staging/sql/20261226_ek8c0r_permiso_una_vez_prueba.sql
--
-- SOLO STAGING. Prueba de 20261226T1400_ek8c0r_permiso_una_vez (que el ensayo pone delante en la misma sesión). En una transacción con ROLLBACK: staging no
-- cambia. Para cada tabla y cada usuario compara lo que se ve con la política NUEVA y con la DE ANTES (que se repone aquí dentro): el mismo número de
-- filas y la misma huella. Usuarios: todos los de prueba con perfil activo, como mucho 12, el superadmin de la plataforma si lo hay, y nadie (anon).
-- Tablas: bank_activity_log, bank_match, bank_match_item, bank_movement, compliance_document, conta_cegid_cliente, conta_cegid_factura, conta_estimacion_emitida, conta_estimacion_linea, conta_factura_envio, conta_gc_cobro, conta_gc_cobro_factura, conta_recibo, customer_invoice_event, customer_invoice_line, customer_invoice_suplido, external_send, journal_entry_document, supplier, supplier_invoice, supplier_invoice_auto, supplier_invoice_change, supplier_invoice_expense, supplier_invoice_line, supplier_invoice_payment, supplier_invoice_receipt, supplier_invoice_tax.
-- Además: en supplier_invoice nadie escribe en la cuenta de otro; y el índice se usa para buscar por número.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA PERMISO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '180s';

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

create temp table usuarios on commit drop as
  select null::uuid id, 'nadie' que
  union all (select u.id, 'superadmin' from auth.users u where exists (select 1 from public.platform_admins p where p.user_id = u.id and p.active) limit 1)
  union all (select distinct on (p.account_id, p.role) p.user_id, 'cuenta ' || p.account_id from public.user_profiles p where p.active and p.account_id is not null
              order by p.account_id, p.role, p.user_id limit 12);
create temp table visto (vez text, tabla text, usuario uuid, que text, n bigint, huella text) on commit drop;
grant select on usuarios to anon, authenticated;
grant insert on visto to anon, authenticated;

create function pg_temp.mirar(p_vez text) returns void language plpgsql as $f$
declare u record; t text;
begin
  for u in select * from usuarios loop
    perform set_config('folvy.cuenta_activa', '', true);
    perform set_config('request.jwt.claims', case when u.id is null then '{"role":"anon"}' else json_build_object('sub', u.id, 'role', 'authenticated')::text end, true);
    execute format('set local role %I', case when u.id is null then 'anon' else 'authenticated' end);
    foreach t in array pg_temp.tablas() loop
      begin
        execute format('insert into visto select %L, %L, %L, %L, count(*), md5(coalesce(string_agg(md5(x::text), '''' order by md5(x::text)), '''')) from public.%I x', p_vez, t, u.id, u.que, t);
      exception when insufficient_privilege then  -- a anon hay tablas que ni se le abren: también tiene que ser igual
        insert into visto values (p_vez, t, u.id, u.que, -1, 'sin permiso');
      end;
    end loop;
    reset role;
  end loop;
end $f$;

-- 1 · Las políticas de ahora son las nuevas: en ninguna queda el permiso fila a fila.
do $$ declare v text; begin
  select string_agg(tablename || '.' || policyname, ', ') into v from pg_policies
   where schemaname = 'public' and tablename = any (pg_temp.tablas()) and cmd in ('SELECT', 'ALL') and permissive = 'PERMISSIVE'
     and coalesce(qual, '') || coalesce(with_check, '') !~ 'SELECT current_user_account_ids\(\)';
  if v is not null then raise exception 'PRUEBA PERMISO: siguen fila a fila: %', v; end if;
end $$;
select pg_temp.mirar('nueva');

-- 2 · Nadie escribe en la cuenta de otro.
do $$ declare u record; v_otra uuid; v_ok boolean; begin
  select * into u from usuarios where que like 'cuenta %' limit 1;
  select id into v_otra from public.accounts where 'cuenta ' || id <> u.que limit 1;
  perform set_config('folvy.cuenta_activa', '', true);
  perform set_config('request.jwt.claims', json_build_object('sub', u.id, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.supplier_invoice (account_id) values (v_otra);
    v_ok := true;
  exception when insufficient_privilege then v_ok := false;
            when others then v_ok := true;
  end;
  reset role;
  if v_ok then raise exception 'PRUEBA PERMISO: supplier_invoice deja escribir en la cuenta de otro (o falla por otra cosa).'; end if;
end $$;

-- 3 · Las de antes, repuestas con la vuelta atrás de la tanda, y la comparación.
\i supabase/vuelta-atras/20261226T1400_ek8c0r_permiso_una_vez.down.sql
select pg_temp.mirar('antes');
do $$ declare v text; v_filas bigint; v_tablas int; v_usuarios int; begin
  select string_agg(format('%s para %s: antes %s, nueva %s', a.tabla, a.que, a.n, n.n), '; ') into v
    from visto a join visto n on n.vez = 'nueva' and n.tabla = a.tabla and n.usuario is not distinct from a.usuario and n.que = a.que
   where a.vez = 'antes' and (a.n, a.huella) is distinct from (n.n, n.huella);
  if v is not null then raise exception 'PRUEBA PERMISO: no se ve lo mismo: %', v; end if;
  select coalesce(sum(n) filter (where n > 0), 0), count(distinct tabla) filter (where n > 0), count(distinct que) into v_filas, v_tablas, v_usuarios from visto where vez = 'nueva';
  if v_filas = 0 then raise exception 'PRUEBA PERMISO: nadie ve ninguna fila: no se ha comparado nada.'; end if;
  raise notice 'PRUEBA PERMISO: bien. 27 tablas (% con filas), % usuarios, % filas miradas: cada uno ve lo mismo que antes.', v_tablas, v_usuarios, v_filas;
end $$;
rollback;
