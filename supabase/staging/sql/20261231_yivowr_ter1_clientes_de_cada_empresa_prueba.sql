-- supabase/staging/sql/20261231_yivowr_ter1_clientes_de_cada_empresa_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba del TER1 (20261231T1240_yivowr_ter1_clientes_de_cada_empresa), en una transacción con ROLLBACK. Nombra lo que
-- añade: public.conta_venta_cliente_empresa, public._conta_venta_terceros_de(uuid), public._conta_venta_cliente_puede(uuid),
-- public.conta_venta_clientes_de_empresa(uuid), public.conta_venta_cliente_buscar(uuid,text,integer) y
-- public.conta_venta_cliente_en_empresa(uuid,uuid,boolean).
--
-- La cuenta A de la semilla, convertida en despacho, con su empresa (Mia) y la de un cliente suyo (Bar). Todo inventado.
--   1 · Cada empresa, con los suyos: por factura (también en borrador), cuota y compra. Ni los de la otra ni los que no son de nadie.
--   2 · La empresa del despacho ve además su Directorio; la del Bar, no.
--   3 · Buscar: por nombre, solo los suyos; con el NIF entero, o el nombre entero de quien no tiene NIF, también el de fuera, marcado. «%» no es
--       un comodín.
--   4 · Elegir el de otra empresa lo pone en esta, una sola vez, y sin quitarlo de la otra. El proveedor nuevo entra sin papel de cliente.
--   5 · Una cuenta que no es de un despacho: null, como hasta ahora, y no se apunta nada. Otra cuenta y sin sesión: no.
--   6 · La vuelta atrás no toca ninguna ficha, y vuelve a entrar.

\set ON_ERROR_STOP on
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA TER1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_venta_terceros_de(uuid)') is null then raise exception 'PRUEBA TER1 · 0: falta la 1240 delante.'; end if;
end $$;
create temp table _t (k text primary key, ref uuid) on commit drop;
grant select on _t to authenticated;

do $$
declare a uuid := 'c01a0000-0000-4000-8000-00000000000a'; b uuid := 'c01b0000-0000-4000-8000-00000000000b'; mia uuid; bar uuid; sv uuid; s uuid; v uuid; v_k text;
        m date := date_trunc('month', now() at time zone 'Europe/Madrid')::date;
begin
  update public.accounts set tax_advisor_since = now() where id = a;
  update public.accounts set tax_advisor_since = null where id = b;
  insert into public.company (account_id, legal_name) values (a, 'Asesoría Inventada TER1 SL') returning id into mia;
  insert into public.company (account_id, legal_name) values (a, 'Bar Inventado TER1 SL') returning id into bar;
  insert into public.conta_servicio (account_id, company_id, clave, nombre, forma) values (a, mia, 'ter1_cuota', 'Cuota TER1', 'fijo_mes') returning id into sv;
  insert into _t values ('mia', mia), ('bar', bar);
  foreach v_k in array array['de mia', 'del bar', 'del directorio', 'de nadie', 'nuevo'] loop
    insert into public.party (account_id, name, source, tax_id) values (a, 'Terprueba ' || v_k, case v_k when 'del directorio' then 'crm' else 'migrated' end, case v_k when 'del bar' then 'X0000000T' end) returning id into v;
    insert into public.party_role (account_id, party_id, role) values (a, v, 'customer');
    insert into _t values (v_k, v);
  end loop;
  insert into public.party (account_id, name, source) values (a, 'Terprueba proveedor nuevo', 'manual') returning id into v; insert into _t values ('proveedor nuevo', v);
  -- El proveedor del Bar: por su factura recibida.
  insert into public.supplier (account_id, name) values (a, 'Terprueba proveedor') returning id into s;
  select r.party_id into v from public.party_role r where r.supplier_id = s;
  if v is null then
    insert into public.party (account_id, name, source) values (a, 'Terprueba proveedor', 'migrated') returning id into v;
    insert into public.party_role (account_id, party_id, role, supplier_id) values (a, v, 'supplier', s);
  end if;
  insert into _t values ('proveedor', v);
  insert into public.supplier_invoice (account_id, company_id, supplier_id) values (a, bar, s);
  -- Mia factura y tiene una cuota (así es empresa del despacho); el Bar tiene un borrador.
  insert into public.customer_invoice (account_id, company_id, party_id) values (a, mia, (select ref from _t where k = 'de mia')), (a, bar, (select ref from _t where k = 'del bar'));
  insert into public.conta_linea (account_id, company_id, party_id, servicio_id, origen, desde, suscripcion_gc_id) values (a, mia, (select ref from _t where k = 'de mia'), sv, 'gocardless', m, 'SB_TER1');
  insert into public.party (account_id, name, source, tax_id) values (b, 'Terprueba de la otra cuenta', 'migrated', 'X0000000T') returning id into v; insert into _t values ('otra', v);
end $$;

create function pg_temp.quien(p_k text) returns text language sql as $$
  select coalesce(string_agg(t.k, ', ' order by t.k), '—') from _t t where t.ref = any (public.conta_venta_clientes_de_empresa((select ref from _t where k = p_k))) $$;
create function pg_temp.busca(p_k text, p_q text) returns text language sql as $$
  select coalesce(string_agg((x->>'nombre') || case when (x->>'de_otra')::boolean then ' (de otra)' else '' end, ', ' order by x->>'nombre'), '—')
    from jsonb_array_elements(public.conta_venta_cliente_buscar((select ref from _t where k = p_k), p_q, 12)) x $$;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true) \gset _
do $$
declare v text; f uuid; n integer; b uuid;
begin
  v := pg_temp.quien('bar');
  if v <> 'del bar, proveedor' then raise exception 'PRUEBA TER1 · 1 FALLA (el Bar): %', v; end if;
  v := pg_temp.quien('mia');
  if v <> 'de mia, del directorio' then raise exception 'PRUEBA TER1 · 1-2 FALLA (Mia): %', v; end if;
  raise notice 'PRUEBA TER1 · 1-2 bien: cada empresa, con los suyos, y la del despacho, con su Directorio';

  v := pg_temp.busca('bar', 'terprueba') || ' | ' || pg_temp.busca('mia', 'x0000000-t') || ' | ' || pg_temp.busca('mia', 'X00000') || ' | ' || pg_temp.busca('mia', 'terprueba del bar') || ' | ' || pg_temp.busca('mia', '%%') || ' | ' || pg_temp.busca('bar', 'x0000000t')
    || ' | ' || pg_temp.busca('bar', 'x-0000') || ' | ' || pg_temp.busca('bar', 'terprueba de  NADIE');
  if v <> 'Terprueba del bar, Terprueba proveedor | Terprueba del bar (de otra) | — | — | — | Terprueba del bar | Terprueba del bar | Terprueba de nadie (de otra)' then raise exception 'PRUEBA TER1 · 3 FALLA: %', v; end if;
  raise notice 'PRUEBA TER1 · 3 bien: por nombre, los suyos; con el NIF entero, también el de otra empresa';

  for n in 1..2 loop
    if not public.conta_venta_cliente_en_empresa((select ref from _t where k = 'mia'), (select ref from _t where k = 'del bar')) then raise exception 'PRUEBA TER1 · 4 FALLA: no lo apunta'; end if;
  end loop;
  perform public.conta_venta_cliente_en_empresa((select ref from _t where k = 'bar'), (select ref from _t where k = 'proveedor nuevo'), false);
  v := pg_temp.quien('mia') || ' | ' || pg_temp.quien('bar') || ' | ' || pg_temp.busca('mia', 'x0000000t');
  if v <> 'de mia, del bar, del directorio | del bar, proveedor, proveedor nuevo | Terprueba del bar' then raise exception 'PRUEBA TER1 · 4 FALLA: %', v; end if;
  if exists (select 1 from public.party_role r where r.party_id = (select ref from _t where k = 'proveedor nuevo')) then raise exception 'PRUEBA TER1 · 4 FALLA: al proveedor nuevo le ha puesto un papel'; end if;
  begin
    perform public.conta_venta_cliente_en_empresa((select ref from _t where k = 'mia'), (select ref from _t where k = 'otra')); raise exception 'PRUEBA TER1 · 4 FALLA: coge una ficha de otra cuenta';
  exception when insufficient_privilege then null; end;
  raise notice 'PRUEBA TER1 · 4 bien: el elegido entra en esta empresa y sigue en la suya';
  begin
    perform 1 from public.conta_venta_cliente_empresa; raise exception 'PRUEBA TER1 · 5 FALLA: la tabla se lee desde fuera';
  exception when insufficient_privilege then null; end;
  begin
    perform public._conta_venta_terceros_de((select ref from _t where k = 'mia')); raise exception 'PRUEBA TER1 · 5 FALLA: la función de dentro se puede llamar';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true) \gset _
do $$
declare b uuid := (select id from public.company where account_id = 'c01b0000-0000-4000-8000-00000000000b' limit 1); f text;
begin
  if b is null then raise exception 'PRUEBA TER1 · 5: la cuenta B no tiene empresa a la vista'; end if;
  if public.conta_venta_clientes_de_empresa(b) is not null or public.conta_venta_cliente_buscar(b, 'terprueba') is not null
     or public.conta_venta_cliente_en_empresa(b, (select ref from _t where k = 'otra')) then raise exception 'PRUEBA TER1 · 5 FALLA: cambia en una cuenta que no es de un despacho'; end if;
  foreach f in array array['select public.conta_venta_clientes_de_empresa($1)', 'select public.conta_venta_cliente_buscar($1, ''terprueba'')', 'select public.conta_venta_cliente_en_empresa($1, $1)'] loop
    begin
      execute f using (select ref from _t where k = 'mia'); raise exception 'PRUEBA TER1 · 5 FALLA: la otra cuenta entra con %', f;
    exception when insufficient_privilege then null; end;
  end loop;
  raise notice 'PRUEBA TER1 · 5 bien: sin despacho, como hasta ahora; de otra cuenta, no';
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_venta_clientes_de_empresa(uuid)', 'execute') or has_function_privilege('anon', 'public.conta_venta_cliente_buscar(uuid,text,integer)', 'execute')
     or has_function_privilege('anon', 'public.conta_venta_cliente_en_empresa(uuid,uuid,boolean)', 'execute') or has_function_privilege('authenticated', 'public._conta_venta_cliente_puede(uuid)', 'execute') then
    raise exception 'PRUEBA TER1 · 5 FALLA: permisos'; end if;
end $$;

\i supabase/vuelta-atras/20261231T1240_yivowr_ter1_clientes_de_cada_empresa.down.sql
do $$ begin
  if to_regclass('public.conta_venta_cliente_empresa') is not null or to_regprocedure('public.conta_venta_clientes_de_empresa(uuid)') is not null
     or (select count(*) from public.party p join _t t on t.ref = p.id) <> 8 then raise exception 'PRUEBA TER1 · 6 FALLA: la vuelta atrás'; end if;
end $$;
\i supabase/migrations/20261231T1240_yivowr_ter1_clientes_de_cada_empresa.sql
do $$ begin
  if to_regprocedure('public.conta_venta_clientes_de_empresa(uuid)') is null then raise exception 'PRUEBA TER1 · 6 FALLA: no vuelve a entrar'; end if;
  raise notice 'PRUEBA TER1 · 6 bien: la vuelta atrás no toca ninguna ficha, y vuelve a entrar';
end $$;
rollback;
