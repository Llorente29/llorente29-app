-- supabase/staging/sql/20261226_ek8c0r_recibidas_de_una_vez_prueba.sql
--
-- SOLO STAGING. Prueba de 20261226T1700_ek8c0r_recibidas_de_una_vez. En una transacción con ROLLBACK: staging no cambia. Entrando como usuario:
--   a. de una vez sale lo mismo que preguntando factura a factura a las tres funciones de siempre;
--   b. la que falla no viene, y no tumba a las demás; con la empresa de otra cuenta no viene nada;
--   c. sin sesión no se puede llamar; y la vuelta atrás la quita.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA DE UNA VEZ: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '60s';

create temp table casos on commit drop as
  select c.id empresa, c.account_id cuenta, u.user_id usuario from (
    select f.company_id, f.account_id, count(*) n from public.supplier_invoice f where f.company_id is not null and f.supplier_id is not null and f.invoice_date is not null group by 1, 2 order by 3 desc limit 30) t
    join public.company c on c.id = t.company_id and c.account_id = t.account_id
    join lateral (select p.user_id from public.user_profiles p where p.account_id = t.account_id and p.active order by p.user_id limit 1) u on true
   limit 4;
create temp table facturas on commit drop as
  select k.empresa, f.id, f.supplier_id, f.invoice_date from casos k
    join lateral (select id, supplier_id, invoice_date from public.supplier_invoice f where f.company_id = k.empresa and f.supplier_id is not null and f.invoice_date is not null order by f.invoice_date desc, f.id limit 8) f on true;
grant select on casos, facturas to authenticated;

do $$ declare k record; f record; v jsonb; v_uno jsonb; v_n int := 0; v_prop int := 0; v_ajena uuid; begin
  for k in select * from casos loop
    perform set_config('folvy.cuenta_activa', '', true), set_config('request.jwt.claims', json_build_object('sub', k.usuario, 'role', 'authenticated')::text, true);
    set local role authenticated;
    v := public.conta_recibidas_de_una_vez(k.empresa, (select array_agg(invoice_date) from facturas where empresa = k.empresa),
      (select jsonb_agg(jsonb_build_object('id', id, 'proveedor', supplier_id)) from facturas where empresa = k.empresa));
    for f in select * from facturas where empresa = k.empresa loop
      begin v_uno := public.conta_recibida_fecha(k.empresa, f.invoice_date); exception when others then v_uno := null; end;
      if v->'fechas'->(f.invoice_date::text) is distinct from v_uno then raise exception 'PRUEBA DE UNA VEZ: la fecha % no sale igual.', f.invoice_date; end if;
      begin v_uno := public.conta_gasto_aprendido(k.empresa, f.supplier_id); exception when others then v_uno := null; end;
      if v->'aprendido'->(f.supplier_id::text) is distinct from v_uno then raise exception 'PRUEBA DE UNA VEZ: lo aprendido de % no sale igual.', f.supplier_id; end if;
      if v_uno->>'cuenta' is null then
        begin v_uno := public.conta_gasto_propuesto(k.empresa, f.supplier_id, f.id); exception when others then v_uno := null; end;
        v_prop := v_prop + 1;
      else v_uno := null; end if;
      if coalesce(v->'propuesto'->(f.id::text), 'null') is distinct from coalesce(v_uno, 'null') then raise exception 'PRUEBA DE UNA VEZ: lo propuesto para % no sale igual.', f.id; end if;
      v_n := v_n + 1;
    end loop;
    -- b · Un proveedor que no existe no tumba a los demás.
    v := public.conta_recibidas_de_una_vez(k.empresa, null, jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'proveedor', gen_random_uuid())));
    if v->'fechas' <> '{}' then raise exception 'PRUEBA DE UNA VEZ: sin fechas, salen fechas.'; end if;
    reset role;
  end loop;
  if v_n = 0 then raise exception 'PRUEBA DE UNA VEZ: no hay facturas con las que probar.'; end if;
  -- La empresa de otra cuenta: las tres dicen que no, y no viene nada.
  select c.id into v_ajena from public.company c where not exists (select 1 from public.user_profiles p where p.user_id = (select usuario from casos limit 1) and p.account_id = c.account_id)
    and not exists (select 1 from public.platform_admins a where a.user_id = (select usuario from casos limit 1)) and c.account_id not in (select cuenta from casos) limit 1;
  if v_ajena is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', (select usuario from casos limit 1), 'role', 'authenticated')::text, true);
    if not public.belongs_to_account((select account_id from public.company where id = v_ajena)) then
      set local role authenticated;
      v := public.conta_recibidas_de_una_vez(v_ajena, array[current_date], jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'proveedor', gen_random_uuid())));
      reset role;
      if v <> '{"fechas": {}, "aprendido": {}, "propuesto": {}}' then raise exception 'PRUEBA DE UNA VEZ: de la empresa de otra cuenta sale %', v; end if;
    end if;
  end if;
  if has_function_privilege('anon', 'public.conta_recibidas_de_una_vez(uuid, date[], jsonb)', 'execute') then raise exception 'PRUEBA DE UNA VEZ: sin sesión se puede llamar.'; end if;
  raise notice 'PRUEBA DE UNA VEZ: % facturas, % con propuesta, igual que de una en una. Empresa ajena probada: %.', v_n, v_prop, v_ajena is not null;
end $$;

\i supabase/vuelta-atras/20261226T1700_ek8c0r_recibidas_de_una_vez.down.sql
do $$ begin
  if to_regprocedure('public.conta_recibidas_de_una_vez(uuid, date[], jsonb)') is not null then raise exception 'PRUEBA DE UNA VEZ: la vuelta atrás no la quita.'; end if;
  raise notice 'PRUEBA DE UNA VEZ: bien.';
end $$;
rollback;
