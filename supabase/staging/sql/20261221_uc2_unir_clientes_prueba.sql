-- supabase/staging/sql/20261221_uc2_unir_clientes_prueba.sql
--
-- SOLO STAGING. Prueba de la tanda UC2 (1900 y 1910: unir los clientes del CRM y de Sumied), con \i dentro de la transacción
-- y ROLLBACK: staging no cambia. Con un despacho inventado (todos los NIF, de ceros). Comprueba, con los caminos de verdad:
--   · la pasada (_conta_unir_clientes): enlaza la que casa, hace cliente a la ficha que no lo era, crea la ficha del CRM de
--     la que falta y la fila del despacho del cliente que falta; deja dudosas las de NIF repetido y no toca las sin NIF;
--   · se puede pasar dos veces: la segunda no hace nada;
--   · las altas futuras: un cliente nuevo del CRM trae su fila del despacho, y una fila nueva de ERP10 trae su ficha;
--   · la vuelta atrás de la 1910 deja el despacho como estaba, y la de la 1900 quita disparadores, funciones y registro.
--
-- sin usuario: las funciones son internas (_conta_union_*, sin permiso para authenticated); solo las llaman la 1910 y los
-- disparadores, que corren con el dueño. Lo que hace un usuario (dar de alta) se prueba con el insert que lo dispara.
begin;
\i supabase/migrations/20261221T1900_pia2x2_uc2_unir_clientes.sql
\i supabase/migrations/20261221T1910_pia2x2_uc2_unir_clientes_datos.sql
do $$
declare
  d constant uuid := 'aaaaaaaa-0000-0000-0000-00000000dd01';
  v jsonb;
  n int;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA UC2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_unir_clientes(uuid,text)') is null then raise exception 'PRUEBA UC2: falta la 1900.'; end if;

  insert into public.accounts (id, name, slug, tax_advisor_since) values (d, 'Despacho de Prueba Inventado', 'uc2-prueba-inventado', now());
  insert into public.company (id, account_id, legal_name, tax_id) values
    ('cccccccc-0000-0000-0000-00000000dd01', d, 'Empresa Uno Inventada', 'B00000001'),
    ('cccccccc-0000-0000-0000-00000000dd02', d, 'Empresa Dos Inventada', 'B00000002');
  insert into public.party (id, account_id, name, tax_id) values
    ('dddddddd-0000-0000-0000-00000000dd01', d, 'Uno Inventado', 'B00000001'),
    ('dddddddd-0000-0000-0000-00000000dd02', d, 'Dos Inventado', 'B00000002'),
    ('dddddddd-0000-0000-0000-00000000dd04', d, 'Solo CRM Inventado', 'B00000004'),
    ('dddddddd-0000-0000-0000-00000000dd06', d, 'Sin NIF Inventado', null),
    ('dddddddd-0000-0000-0000-00000000dd07', d, 'Ficha sin CRM Inventada', 'B00000009');
  -- El punto de partida, sin que los disparadores de la 1900 unan nada todavía (se apagan dentro de la transacción).
  alter table public.conta_despacho_empresa disable trigger conta_despacho_empresa_union;
  alter table public.conta_crm_cliente_estado disable trigger conta_crm_cliente_estado_union;
  insert into public.conta_despacho_empresa (account_id, codigo, origen, erp10) values
    (d, '1000', 'erp10', '{"nif":"B00000005","nombre":"Renta Inventada","renta":true}'),
    (d, '1002', 'erp10', '{"nif":"B-00000002","nombre":"Dos Repetida Inventada"}'),
    (d, '1003', 'erp10', '{"nif":"B00000009","nombre":"Nueve Inventada"}'),
    (d, '1004', 'erp10', '{"nombre":"Sin NIF Inventada"}');
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque)
  select id, d, 'activo', 'prueba' from public.party where account_id = d and id <> 'dddddddd-0000-0000-0000-00000000dd07';
  alter table public.conta_despacho_empresa enable trigger conta_despacho_empresa_union;
  alter table public.conta_crm_cliente_estado enable trigger conta_crm_cliente_estado_union;

  create temp table _uc2_antes on commit drop as
    select e.id, e.party_id from public.conta_despacho_empresa e where e.account_id = d;
  insert into _uc2_antes select null, p.id from public.party p where p.account_id = d;

  v := public._conta_unir_clientes(d, 'prueba-uc2');
  raise notice 'PRUEBA UC2 · la pasada: %', v;
  if (select party_id from public.conta_despacho_empresa where account_id = d and company_id = 'cccccccc-0000-0000-0000-00000000dd01')
     is distinct from 'dddddddd-0000-0000-0000-00000000dd01' then raise exception 'PRUEBA UC2: la Uno no se ha enlazado.'; end if;
  if (select party_id from public.conta_despacho_empresa where account_id = d and codigo = '1003')
     is distinct from 'dddddddd-0000-0000-0000-00000000dd07' then raise exception 'PRUEBA UC2: la 1003 no se ha enlazado con su ficha.'; end if;
  if not exists (select 1 from public.conta_crm_cliente_estado where party_id = 'dddddddd-0000-0000-0000-00000000dd07') then
    raise exception 'PRUEBA UC2: la ficha de la 1003 no se ha hecho cliente del CRM.'; end if;
  select count(*) into n from public.conta_despacho_empresa e join public.party p on p.id = e.party_id
   join public.conta_crm_cliente_estado s on s.party_id = p.id join public.party_role r on r.party_id = p.id and r.role = 'customer'
   where e.account_id = d and e.codigo = '1000' and p.tax_id = 'B00000005' and s.solo_renta;
  if n <> 1 then raise exception 'PRUEBA UC2: la 1000 no tiene su ficha del CRM (party, papel, estado de solo renta).'; end if;
  if not exists (select 1 from public.conta_despacho_empresa where account_id = d and party_id = 'dddddddd-0000-0000-0000-00000000dd04' and company_id is null) then
    raise exception 'PRUEBA UC2: el cliente Solo CRM no tiene su fila del despacho.'; end if;
  if exists (select 1 from public.conta_despacho_empresa where account_id = d and (codigo in ('1002', '1004') or company_id = 'cccccccc-0000-0000-0000-00000000dd02') and party_id is not null) then
    raise exception 'PRUEBA UC2: se ha unido una dudosa (NIF repetido o sin NIF).'; end if;
  if exists (select 1 from public.conta_despacho_empresa where account_id = d and party_id = 'dddddddd-0000-0000-0000-00000000dd06') then
    raise exception 'PRUEBA UC2: el cliente sin NIF tiene fila.'; end if;

  v := public._conta_unir_clientes(d, 'prueba-uc2-otra');
  if exists (select 1 from public.conta_union_cliente_log where origen = 'prueba-uc2-otra' and accion <> 'dudosa') then
    raise exception 'PRUEBA UC2: la segunda pasada ha hecho algo: %', v; end if;

  -- Las altas futuras.
  insert into public.party (id, account_id, name, tax_id) values ('dddddddd-0000-0000-0000-00000000dda1', d, 'Nuevo CRM Inventado', 'B00000077');
  insert into public.conta_crm_cliente_estado (party_id, account_id, estado, porque) values ('dddddddd-0000-0000-0000-00000000dda1', d, 'activo', 'prueba');
  if not exists (select 1 from public.conta_despacho_empresa where account_id = d and party_id = 'dddddddd-0000-0000-0000-00000000dda1') then
    raise exception 'PRUEBA UC2: un cliente nuevo del CRM no trae su fila del despacho.'; end if;
  insert into public.conta_despacho_empresa (account_id, codigo, origen, erp10) values (d, '2000', 'erp10', '{"nif":"B00000088","nombre":"Nueva ERP10 Inventada"}');
  if not exists (select 1 from public.conta_despacho_empresa e join public.conta_crm_cliente_estado s on s.party_id = e.party_id
                  where e.account_id = d and e.codigo = '2000') then
    raise exception 'PRUEBA UC2: una empresa nueva del despacho no trae su ficha del CRM.'; end if;
  -- Lo de la prueba pasa a ser de la 1910, para que su vuelta atrás lo deshaga.
  delete from public.conta_crm_cliente_nota where account_id = d and party_id in (select id from public.party where account_id = d and tax_id in ('B00000077', 'B00000088'));
  delete from public.conta_crm_cliente_estado where account_id = d and party_id in (select id from public.party where account_id = d and tax_id in ('B00000077', 'B00000088'));
  delete from public.party_role where account_id = d and party_id in (select id from public.party where account_id = d and tax_id in ('B00000077', 'B00000088'));
  delete from public.conta_despacho_empresa where account_id = d and (codigo = '2000' or party_id = 'dddddddd-0000-0000-0000-00000000dda1');
  delete from public.party where account_id = d and tax_id in ('B00000077', 'B00000088');
  delete from public.conta_union_cliente_log where account_id = d and origen in ('alta', 'prueba-uc2-otra');
  update public.conta_union_cliente_log set origen = '20261221T1910' where account_id = d and origen = 'prueba-uc2';
end $$;
\i supabase/vuelta-atras/20261221T1910_pia2x2_uc2_unir_clientes_datos.down.sql
do $$
declare d constant uuid := 'aaaaaaaa-0000-0000-0000-00000000dd01';
begin
  if exists (select e.id, e.party_id from public.conta_despacho_empresa e where e.account_id = d
             except select id, party_id from _uc2_antes where id is not null)
     or exists (select id, party_id from _uc2_antes where id is not null
                except select e.id, e.party_id from public.conta_despacho_empresa e where e.account_id = d) then
    raise exception 'PRUEBA UC2: la vuelta atrás de la 1910 no deja las filas del despacho como estaban.';
  end if;
  if exists (select p.id from public.party p where p.account_id = d except select party_id from _uc2_antes where id is null) then
    raise exception 'PRUEBA UC2: la vuelta atrás de la 1910 deja fichas que creó.';
  end if;
  if exists (select 1 from public.party_role where account_id = d) or exists (select 1 from public.conta_crm_cliente_nota where account_id = d) then
    raise exception 'PRUEBA UC2: la vuelta atrás de la 1910 deja papeles o notas.';
  end if;
end $$;
\i supabase/vuelta-atras/20261221T1900_pia2x2_uc2_unir_clientes.down.sql
do $$
begin
  if to_regclass('public.conta_union_cliente_log') is not null or to_regprocedure('public._conta_unir_clientes(uuid,text)') is not null
     or exists (select 1 from pg_trigger where tgname in ('conta_despacho_empresa_union', 'conta_crm_cliente_estado_union')) then
    raise exception 'PRUEBA UC2: la vuelta atrás de la 1900 deja algo.';
  end if;
  raise notice 'PRUEBA UC2: bien.';
end $$;
rollback;
