-- supabase/staging/sql/20261220_w7l5m0_te2_apuntar_extra_prueba.sql
--
-- SOLO STAGING / LOCAL. Prueba de TE2 (20261220T1030_w7l5m0_te2_apuntar_extra), cuenta A de pruebas, clientes inventados (T11), y ROLLBACK.
--   1. La migración, dos veces (con C7b3, la de TE1 y lo que TE1 lee de CUO2 si falta).
--   2. Apuntar con clave crea el trabajo (3 plazos al céntimo) y marca la clave en sus plazos.
--   3. La misma clave otra vez NO crea otro: devuelve el primero con repetido = true y la misma cuenta de plazos (el doble clic).
--   4. Otra clave sí crea otro; sin clave, siempre crea.
--   5. Quien no es administrador ni encargado no apunta (42501).
-- Esta migración solo añade; no cambia ningún objeto en caliente.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA TE2: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '120s';
set local lock_timeout = '120s';
create temp table _g (clave text primary key, v text) on commit drop;
grant all on _g to public;

\i supabase/migrations/20261217T1500_t5sz4q_c7b3_cargo_extra.sql
do $$ begin
  if to_regclass('public.conta_cobro_aprobador') is null then
    create table public.conta_cobro_aprobador (company_id uuid not null references public.company(id) on delete cascade, account_id uuid not null references public.accounts(id) on delete cascade,
      user_id uuid not null, puesto_por uuid, puesto_por_name text, puesto_at timestamptz not null default now(), primary key (company_id, user_id));
    create function public._conta_cuota_es_aprobador_de(p_company uuid, p_user uuid) returns boolean language sql stable security definer set search_path = public as
      $f$ select p_user is not null and exists (select 1 from public.conta_cobro_aprobador a join public.user_profiles up on up.user_id = a.user_id and up.account_id = a.account_id and up.active where a.company_id = p_company and a.user_id = p_user) $f$;
    create function public._conta_cuota_es_aprobador(p_company uuid) returns boolean language sql stable security definer set search_path = public as
      $f$ select public._conta_cuota_es_aprobador_de(p_company, auth.uid()) $f$;
    grant execute on function public._conta_cuota_es_aprobador(uuid) to authenticated, service_role;
  end if;
end $$;
\i supabase/migrations/20261220T0900_w3k7pe_te1_trabajo_extra.sql
\i supabase/migrations/20261220T1030_w7l5m0_te2_apuntar_extra.sql
\i supabase/migrations/20261220T1030_w7l5m0_te2_apuntar_extra.sql
do $$ begin
  if to_regprocedure('public.conta_trabajo_extra_apuntar(uuid,uuid,uuid,text,integer,text,integer,text,text,text,text)') is null then raise exception 'TE2 · 1: falta la función.'; end if;
  raise notice 'TE2 · 1: la 1030 carga dos veces. OK';
end $$;

do $$
declare v_acc constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_e uuid; v_s uuid := gen_random_uuid(); v_pa uuid := gen_random_uuid();
begin
  select c.id into v_e from public.company c where c.account_id = v_acc order by c.created_at limit 1;
  update public.company set entity_kind = 'self_employed' where id = v_e;
  insert into public.conta_gestoria_ajustes (company_id, account_id, precios_con_iva, iva_pct) values (v_e, v_acc, false, 21)
  on conflict (company_id) do update set precios_con_iva = false, iva_pct = 21;
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma) values (v_s, v_acc, v_e, 'te2-inventado', 'Servicio Inventado TE2', 'fijo_mes');
  insert into public.party (id, account_id, name) values (v_pa, v_acc, 'Cliente Inventado TE2 A');
  insert into public.customer_fiscal (party_id, account_id, legal_name, withholding_rate_id) values (v_pa, v_acc, 'Cliente Inventado TE2 A', null);
  insert into public.conta_cobro_cliente (company_id, party_id, account_id, codigo_cliente, gc_cliente_id) values (v_e, v_pa, v_acc, 9201, 'CU_TE2A');
  insert into public.conta_gc_mandato (company_id, gc_id, account_id, gc_cliente_id, estado) values (v_e, 'MD_TE2A', v_acc, 'CU_TE2A', 'active');
  insert into _g values ('e', v_e::text), ('s', v_s::text), ('pa', v_pa::text);
end $$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', 'c01a0000-0000-4000-8000-0000000000a1', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_s uuid := (select v::uuid from _g where clave = 's'); v_pa uuid := (select v::uuid from _g where clave = 'pa');
  r1 jsonb; r2 jsonb; r3 jsonb; r4 jsonb; n int;
begin
  r1 := public.conta_trabajo_extra_apuntar(v_e, v_pa, v_s, 'Trabajo inventado', 58300, 'plazos', 3, null, null, 'domiciliacion', 'intento-1');
  if (r1->>'repetido')::boolean or jsonb_array_length(r1->'plazos') <> 3 or (r1->>'total_trabajo_cent')::int <> (select sum(total_cent) from public.conta_cargo_extra where trabajo_id = (r1->>'trabajo_id')::uuid) then raise exception 'TE2 · 2: %', r1; end if;
  if (select count(*) from public.conta_cargo_extra where trabajo_id = (r1->>'trabajo_id')::uuid and clave = 'intento-1') <> 3 then raise exception 'TE2 · 2: la clave no quedó en los 3 plazos'; end if;
  raise notice 'TE2 · 2: apuntar con clave. OK';

  r2 := public.conta_trabajo_extra_apuntar(v_e, v_pa, v_s, 'Trabajo inventado', 58300, 'plazos', 3, null, null, 'domiciliacion', 'intento-1');
  if not (r2->>'repetido')::boolean or r2->>'trabajo_id' <> r1->>'trabajo_id' or jsonb_array_length(r2->'plazos') <> 3 or r2->>'frase' not like 'Ya estaba apuntado:%' then raise exception 'TE2 · 3: %', r2; end if;
  select count(distinct trabajo_id) into n from public.conta_cargo_extra where company_id = v_e and party_id = v_pa and servicio_id = v_s;
  if n <> 1 then raise exception 'TE2 · 3: el doble clic creó otro trabajo (%).', n; end if;
  raise notice 'TE2 · 3: la misma clave no duplica. OK';

  r3 := public.conta_trabajo_extra_apuntar(v_e, v_pa, v_s, 'Otro inventado', 10000, 'cuota', 1, (select to_char(((now() at time zone 'Europe/Madrid')::date + interval '4 month')::date, 'YYYY-MM')), null, 'domiciliacion', 'intento-2');
  if (r3->>'repetido')::boolean or r3->>'trabajo_id' = r1->>'trabajo_id' then raise exception 'TE2 · 4: %', r3; end if;
  r4 := public.conta_trabajo_extra_apuntar(v_e, v_pa, v_s, 'Sin clave', 10000, 'cuota', 1, (select to_char(((now() at time zone 'Europe/Madrid')::date + interval '5 month')::date, 'YYYY-MM')), null, 'domiciliacion', null);
  if (r4->>'repetido')::boolean then raise exception 'TE2 · 4: sin clave'; end if;
  raise notice 'TE2 · 4: otra clave o ninguna crea. OK';
end $$;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000ff', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000ff', true);
set local role authenticated;
do $$
declare v_e uuid := (select v::uuid from _g where clave = 'e'); v_pa uuid := (select v::uuid from _g where clave = 'pa'); ok boolean := false;
begin
  begin perform public.conta_trabajo_extra_apuntar(v_e, v_pa, null, 'x', 1000, 'cuota', 1, null, null, 'domiciliacion', 'k'); exception when others then ok := true; end;
  if not ok then raise exception 'TE2 · 5: alguien ajeno apuntó un trabajo'; end if;
  raise notice 'TE2 · 5: un ajeno no apunta. OK';
end $$;
rollback;
