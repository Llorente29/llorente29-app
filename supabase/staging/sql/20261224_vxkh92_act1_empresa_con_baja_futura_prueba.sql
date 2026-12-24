-- supabase/staging/sql/20261224_vxkh92_act1_empresa_con_baja_futura_prueba.sql
--
-- ACT1 · La empresa con la baja sin llegar vuelve a estar activa, una sola vez y con su apunte; con la baja ya pasada, no. Todo inventado, en ROLLBACK.
-- sin usuario: la activa la tanda, sin sesión de nadie.
begin;
do $$
declare
  a uuid := gen_random_uuid(); c constant uuid := 'a4966052-1d1d-42f6-ba90-783d1ff68eed'; v_baja date;
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  insert into public.accounts (id, name, slug) values (a, 'Despacho inventado', 'act1-' || left(a::text, 8));
  insert into public.company (id, account_id, legal_name, tax_id, is_active) values (c, a, 'Cliente Inventado 1', 'B00000001', false);
  insert into public.company_activity (account_id, company_id, kind, description, started_on, ended_on, is_main) values (a, c, 'professional', 'Actividad inventada', '2021-01-01', '2026-11-30', true);
  foreach v_baja in array array['2026-11-30', '2026-12-31', '2026-12-31']::date[] loop
    update public.company_activity set ended_on = v_baja where company_id = c;
    -- la misma sentencia de la tanda
    perform public.conta_activar_empresa(k.id) from public.company k
      where k.id = c and not k.is_active and exists (select 1 from public.company_activity x where x.company_id = k.id and x.ended_on >= date '2026-12-24');
    if (select is_active from public.company where id = c) <> (v_baja > '2026-12-24') then raise exception 'PRUEBA act1: con baja el %, activa = %', v_baja, (select is_active from public.company where id = c); end if;
  end loop;
  if (select count(*) from public.conta_empresa_activada where company_id = c) <> 1 then raise exception 'PRUEBA act1: el apunte de la activación tenía que ser uno.'; end if;
  raise notice 'PRUEBA act1: bien.';
end $$;
rollback;
