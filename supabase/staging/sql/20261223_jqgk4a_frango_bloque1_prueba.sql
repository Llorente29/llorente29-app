-- supabase/staging/sql/20261223_jqgk4a_frango_bloque1_prueba.sql
--
-- SOLO STAGING (y una base local). Prueba de las 20261223T2340, 2345 y 2350 de jqgk4a, en ROLLBACK. La 2340, la 2350 y la 2355 son datos de producción: aquí se
-- comprueba que, sin la empresa de Frango, no hacen nada, dos veces. Los importes, los saldos y las guardas los mira el ensayo de producción.
-- La 2345 sí se prueba: public.conta_modelo_pagado responde sin persona delante (el servidor), y a un usuario de otra cuenta le sigue diciendo que no.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.company where id = 'bd73d3ae-2a43-4896-a70a-73f92b62c065') then raise exception 'PRUEBA jqgk4a: esta base tiene la empresa de Frango. No se toca nada.'; end if;
end $$;
create temp table jq_antes as select (select count(*) from public.journal_entry) as j, (select count(*) from public.company_account) as a,
  (select md5(coalesce(string_agg(t::text, '|' order by t.company_id), '')) from public.conta_erp10_salida_empresa t) as s;
\i supabase/migrations/20261223T2340_jqgk4a_frango_tarjeta_y_traspasos.sql
\i supabase/migrations/20261223T2345_jqgk4a_pago_de_modelo_sin_persona.sql
\i supabase/migrations/20261223T2350_jqgk4a_frango_fuera_banco_prosperidad.sql
\i supabase/migrations/20261223T2355_jqgk4a_frango_ajuste_4_2.sql
\i supabase/migrations/20261223T2340_jqgk4a_frango_tarjeta_y_traspasos.sql
\i supabase/migrations/20261223T2345_jqgk4a_pago_de_modelo_sin_persona.sql
\i supabase/migrations/20261223T2350_jqgk4a_frango_fuera_banco_prosperidad.sql
\i supabase/migrations/20261223T2355_jqgk4a_frango_ajuste_4_2.sql
do $$
declare v_a uuid; v_c uuid; v jsonb; v_paro boolean := false;
begin
  if exists (select 1 from public.conta_respaldo_jqgk4a_frango)
     or exists (select 1 from jq_antes where j <> (select count(*) from public.journal_entry) or a <> (select count(*) from public.company_account)
                   or s <> (select md5(coalesce(string_agg(t::text, '|' order by t.company_id), '')) from public.conta_erp10_salida_empresa t)) then
    raise exception 'PRUEBA jqgk4a: sin la empresa de Frango ha tocado algo.';
  end if;

  insert into public.accounts (name, slug) values ('PRUEBA JQGK4A', 'prueba-jqgk4a') returning id into v_a;
  insert into public.company (account_id, legal_name, tax_id, tax_id_type) values (v_a, 'PRUEBA JQGK4A SL', 'B00000000', 'nif_es') returning id into v_c;
  -- a · Sin persona: contesta.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  v := public.conta_modelo_pagado(v_c, '111', '2026-1T');
  if (v ->> 'pagado')::numeric <> 0 or v ->> 'periodo' <> '2026-1T' then raise exception 'PRUEBA jqgk4a · a: sin persona contesta %', v; end if;
  -- b · Con una persona que no es de esa cuenta: no.
  perform set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-00000000dead"}', true);
  set local role authenticated;
  begin
    perform public.conta_modelo_pagado(v_c, '111', '2026-1T');
  exception when no_data_found then v_paro := true;
  end;
  reset role;
  if not v_paro then raise exception 'PRUEBA jqgk4a · b: un usuario de otra cuenta ha visto el modelo.'; end if;
  perform set_config('request.jwt.claims', '', true);
  -- c · anon no puede ni ejecutarla.
  if has_function_privilege('anon', 'public.conta_modelo_pagado(uuid,text,text)', 'execute') then raise exception 'PRUEBA jqgk4a · c: anon puede ejecutarla.'; end if;
end $$;
\i supabase/vuelta-atras/20261223T2345_jqgk4a_pago_de_modelo_sin_persona.down.sql
do $$ begin
  if strpos(pg_get_functiondef('public.conta_modelo_pagado(uuid,text,text)'::regprocedure), 'auth.uid() is not null') > 0 then raise exception 'PRUEBA jqgk4a: la vuelta atrás no la devuelve.'; end if;
  raise notice 'PRUEBA jqgk4a · OK';
end $$;
rollback;
