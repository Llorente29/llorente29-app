-- LAB3k · Las nóminas de Cegid de una empresa con su propia cuenta, solo mientras su cuenta dé permiso al despacho: la misma regla que sus trabajadores
-- (_lab_cegid_permiso, 20261228T1900 kw505m). Si el cliente lo retira, se dejan de leer y de guardar; lo ya guardado se queda en su cuenta.
-- No toca ninguna fila.
-- cambia: _lab_nominas_cegid_cuenta · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_permiso_prueba.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_nominas_cegid_cuenta(uuid,uuid)') is null or to_regprocedure('public._lab_cegid_permiso(uuid,uuid)') is null then
    raise exception 'LAB3k necesita antes LAB3j y la 20261228T1900 de LAB3f.'; end if;
end $$;
select public._respaldar_funcion('public._lab_nominas_cegid_cuenta(uuid,uuid)', '20261228T2000');

-- En qué cuenta está la gente de una empresa que lleva el despacho: la de la empresa. Si no es la del despacho, solo si tiene marca y le da permiso; si no, ninguna.
-- Tampoco si ya la lee otro despacho que la sigue llevando: el laboral de cada uno tiene sus meses, y uno vaciaría los del otro.
create or replace function public._lab_nominas_cegid_cuenta(p_company uuid, p_despacho uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select c.account_id from public.company c join public.accounts a on a.id = c.account_id
   where c.id = p_company and (c.account_id = p_despacho or (a.product_brand is not null and public._lab_cegid_permiso(p_company, p_despacho)))
     and not exists (select 1 from public.lab_nomina_cegid_empresa x join public.conta_despacho_empresa o on o.company_id = x.company_id and o.account_id = x.account_id
                      where x.company_id = p_company and x.account_id <> p_despacho)
$$;
revoke all on function public._lab_nominas_cegid_cuenta(uuid, uuid) from public, anon, authenticated;
grant execute on function public._lab_nominas_cegid_cuenta(uuid, uuid) to service_role;
