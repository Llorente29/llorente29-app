-- supabase/staging/sql/20261224_f2g5nn_cliente_con_su_codigo_prueba.sql
-- EMC3 · Lo que cambia en public.conta_despacho_empresa, con datos inventados y en ROLLBACK: el cambio de ficha de un código respeta «una ficha, una fila» y no crea ni borra fichas.
do $$
declare
  a uuid := gen_random_uuid(); p uuid := gen_random_uuid(); e uuid := gen_random_uuid(); f uuid := gen_random_uuid(); s uuid := gen_random_uuid(); n int; n2 int;
begin
  if to_regclass('public.conta_union_codigo_mano') is null then raise exception 'EMC3: falta la tabla'; end if;
  if has_table_privilege('authenticated', 'public.conta_union_codigo_mano', 'select') then raise exception 'EMC3: la tabla se ve desde fuera'; end if;
  perform set_config('session_replication_role', 'replica', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'emc3-' || left(a::text, 8));
  insert into public.party (id, account_id, name, tax_id) values (p, a, 'Cliente Inventado', 'B00000001'), (e, a, 'Cliente Inventado', 'B00000002');
  insert into public.conta_despacho_empresa (id, account_id, origen, codigo, party_id, erp10) values (f, a, 'erp10', '9001', e, '{"nif":"B00000002"}'), (s, a, 'sumied', null, p, null);
  perform set_config('session_replication_role', 'origin', true);
  select count(*) into n from public.party where account_id = a;
  update public.conta_despacho_empresa set party_id = null where id = s;
  update public.conta_despacho_empresa set party_id = p where id = f;
  update public.conta_despacho_empresa set party_id = e where id = s;
  if (select party_id from public.conta_despacho_empresa where id = f) <> p or (select party_id from public.conta_despacho_empresa where id = s) <> e then
    raise exception 'EMC3: el código no ha cambiado de ficha';
  end if;
  select count(*) into n2 from public.party where account_id = a;
  if n2 <> n then raise exception 'EMC3: ha nacido una ficha'; end if;
  if (select count(distinct tax_id) from public.party where account_id = a and id in (p, e)) <> 2 then raise exception 'EMC3: ha cambiado un N.I.F.'; end if;
end $$;
