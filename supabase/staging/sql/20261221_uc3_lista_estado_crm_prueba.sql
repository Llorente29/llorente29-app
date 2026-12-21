-- supabase/staging/sql/20261221_uc3_lista_estado_crm_prueba.sql
--
-- SOLO STAGING. Prueba de la UC3 (20261221T2100_rix03v_uc3_lista_estado_crm: conta_seleccion_empresas_de), con \i dentro de la
-- transacción y ROLLBACK: staging no cambia. Necesita la UC2 y la asesoría de la semilla P01 (…a0, su administradora …a1).
-- Dentro del ROLLBACK se inventan, en la asesoría (todos los NIF, de ceros):
--   · C1: solo en el CRM, inactivo      → antes salía activa; con la UC3, no activa;
--   · C2: solo en el CRM, activo        → activa;
--   · C3: solo en el CRM, sin estado    → activa, como antes;
--   · C4: con datos de ERP10, inactivo en el CRM   → activa (manda ERP10);
--   · C5: con empresa de Sumied, inactivo en el CRM → activa (manda Sumied).
-- Comprueba también el número de activas del despacho, que si el CRM cambia la lista cambia, que lo demás de la lista no se
-- mueve, y que la vuelta atrás deja la función byte a byte.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA UC3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA UC3: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;

-- En staging la migración va delante de esta prueba, en la misma transacción: se vuelve a la función de antes para que
-- «antes» sea de verdad antes. En una base sin la UC3 no hace nada.
select pg_get_functiondef('public.conta_seleccion_empresas_de(uuid)'::regprocedure) like '%UC3%' as ya_esta \gset
\if :ya_esta
\i supabase/vuelta-atras/20261221T2100_rix03v_uc3_lista_estado_crm.down.sql
\endif

-- Lo inventado, sin disparadores (la UC2 uniría por su cuenta).
set local session_replication_role = replica;
insert into public.party (id, account_id, name, tax_id)
select ('0c300000-0000-4000-8000-00000000000' || n)::uuid, 'd5ac0000-0000-4000-8000-0000000000a0', 'Cliente UC3 Inventado ' || n, 'B0000009' || n
  from generate_series(1, 5) n;
insert into public.company (id, account_id, legal_name, tax_id)
values ('0c300000-0000-4000-8000-0000000000c5', 'd5ac0000-0000-4000-8000-0000000000a0', 'EMPRESA UC3 INVENTADA SL', 'B00000095');
insert into public.conta_despacho_empresa (id, account_id, origen, company_id, party_id, erp10)
select ('0c300000-0000-4000-8000-0000000000e' || n)::uuid, 'd5ac0000-0000-4000-8000-0000000000a0', case when n = 4 then 'erp10' else 'sumied' end,
       case when n = 5 then '0c300000-0000-4000-8000-0000000000c5'::uuid end, ('0c300000-0000-4000-8000-00000000000' || n)::uuid,
       case when n = 4 then '{"nif":"B00000094","nombre":"UC3 De ERP10 Inventada","renta":true}'::jsonb end
  from generate_series(1, 5) n;
insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque)
select ('0c300000-0000-4000-8000-00000000000' || n)::uuid, 'd5ac0000-0000-4000-8000-0000000000a0', case when n = 2 then 'activo' else 'inactivo' end, 'prueba UC3'
  from unnest(array[1, 2, 4, 5]) n;
set local session_replication_role = origin;

create temp table _uc3 (cuando text, l jsonb) on commit drop;
grant all on _uc3 to authenticated;
create temp table _uc3_md5 on commit drop as select md5(pg_get_functiondef('public.conta_seleccion_empresas_de(uuid)'::regprocedure)) h;
select set_config('request.jwt.claims', '{"sub": "d5ac0000-0000-4000-8000-0000000000a1", "role": "authenticated"}', true);
set local role authenticated;
insert into _uc3 values ('antes', public.conta_seleccion_empresas_de('d5ac0000-0000-4000-8000-0000000000a0'));
reset role;

\i supabase/migrations/20261221T2100_rix03v_uc3_lista_estado_crm.sql
set local role authenticated;
insert into _uc3 values ('despues', public.conta_seleccion_empresas_de('d5ac0000-0000-4000-8000-0000000000a0'));
reset role;
-- El CRM cambia: C1 pasa a activo.
update public.conta_crm_cliente_estado set estado = 'activo' where party_id = '0c300000-0000-4000-8000-000000000001';
set local role authenticated;
insert into _uc3 values ('reactivado', public.conta_seleccion_empresas_de('d5ac0000-0000-4000-8000-0000000000a0'));
reset role;

do $$
declare
  v text;
  a jsonb := (select l from _uc3 where cuando = 'antes');
  d jsonb := (select l from _uc3 where cuando = 'despues');
  r jsonb := (select l from _uc3 where cuando = 'reactivado');
  c1 constant text := '0c300000-0000-4000-8000-0000000000e1';
  n_a int; n_d int; n_lista int;
begin
  select string_agg(right(e ->> 'registro', 1) || ':' || (e ->> 'activa'), ' ' order by e ->> 'registro') into v
    from jsonb_array_elements(d -> 'empresas') e where e ->> 'registro' like '0c300000-%';
  if v is distinct from '1:false 2:true 3:true 4:true 5:true' then raise exception 'PRUEBA UC3: activas mal: %', v; end if;
  if not (select (e ->> 'activa')::boolean from jsonb_array_elements(a -> 'empresas') e where e ->> 'registro' = c1) then
    raise exception 'PRUEBA UC3: antes de la UC3 la C1 ya salía no activa; la prueba no prueba nada.'; end if;
  if not (select (e ->> 'activa')::boolean from jsonb_array_elements(r -> 'empresas') e where e ->> 'registro' = c1) then
    raise exception 'PRUEBA UC3: el CRM la pone activa y la lista no.'; end if;
  -- Lo demás, igual: las mismas filas en el mismo orden, y solo cambia «activa» de la C1.
  if (select jsonb_agg(case when e ->> 'registro' = c1 then e - 'activa' else e end order by o) from jsonb_array_elements(a -> 'empresas') with ordinality t(e, o))
     is distinct from
     (select jsonb_agg(case when e ->> 'registro' = c1 then e - 'activa' else e end order by o) from jsonb_array_elements(d -> 'empresas') with ordinality t(e, o)) then
    raise exception 'PRUEBA UC3: la lista cambia en algo más que «activa» de la C1.'; end if;
  if (a -> 'despacho') is distinct from (d -> 'despacho') or (a -> 'cuentas_en_despacho') is distinct from (d -> 'cuentas_en_despacho') then
    raise exception 'PRUEBA UC3: cambia lo del despacho o las cuentas.'; end if;
  -- El número de la pestaña: una menos, y el mismo que da la lista.
  select (x ->> 'activas')::int into n_a from jsonb_array_elements(a -> 'despachos') x where x ->> 'id' = 'd5ac0000-0000-4000-8000-0000000000a0';
  select (x ->> 'activas')::int into n_d from jsonb_array_elements(d -> 'despachos') x where x ->> 'id' = 'd5ac0000-0000-4000-8000-0000000000a0';
  select count(*) into n_lista from jsonb_array_elements(d -> 'empresas') e where (e ->> 'activa')::boolean;
  if n_d is distinct from n_a - 1 or n_d is distinct from n_lista then
    raise exception 'PRUEBA UC3: activas del despacho: antes %, después %, en la lista %.', n_a, n_d, n_lista; end if;
  raise notice 'PRUEBA UC3 · activas: antes %, después % (en la lista, %).', n_a, n_d, n_lista;
end $$;

\i supabase/vuelta-atras/20261221T2100_rix03v_uc3_lista_estado_crm.down.sql
do $$ begin
  if (select h from _uc3_md5) is distinct from md5(pg_get_functiondef('public.conta_seleccion_empresas_de(uuid)'::regprocedure)) then
    raise exception 'PRUEBA UC3: la vuelta atrás no deja la función como estaba.'; end if;
  raise notice 'PRUEBA UC3: bien.';
end $$;
rollback;
