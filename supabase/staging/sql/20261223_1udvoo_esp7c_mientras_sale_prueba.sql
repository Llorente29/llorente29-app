-- supabase/staging/sql/20261223_1udvoo_esp7c_mientras_sale_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261223T1400 (ESP7c), con \i dentro de la transacción y ROLLBACK: staging no cambia.
-- En la empresa del núcleo (semilla K02): con un asiento saliendo a ERP10, lo cambiado y lo borrado se igualan; lo que falta, solo si no es de esa semana.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA ESP7c: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
set local statement_timeout = '60s';
\i supabase/migrations/20261223T1400_1udvoo_esp7c_mientras_sale.sql
\i supabase/migrations/20261223T1400_1udvoo_esp7c_mientras_sale.sql

do $$
declare emp constant uuid := 'c0e20000-0000-4000-8000-0000000000e2'; a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  adm constant text := '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}'; v_e uuid; v_dia date; v text;
begin
  perform set_config('request.jwt.claims', adm, true);
  delete from public.conta_erp10_libro_ingresos where company_id = emp;
  update public.bank_settings set cutover_date = null where company_id = emp;
  perform public.conta_fijar_corte(emp, date '2026-10-31', 'erp10');
  perform public.conta_erp10_traida_sola_poner(emp, true, 'Prueba ESP7c');
  perform public.conta_erp10_cambios_poner(emp, true, 'Prueba ESP7c');
  perform set_config('request.jwt.claims', '', true);
  if has_function_privilege('authenticated', 'public.conta_erp10_cambios_pendientes(uuid, boolean)', 'execute') or has_function_privilege('anon', 'public.conta_erp10_cambios_pendientes(uuid, boolean)', 'execute') then raise exception 'PRUEBA ESP7c · 0: se puede llamar con sesión.'; end if;

  -- Un asiento cualquiera de Sumied, para que esté saliendo.
  v_dia := date '2026-11-20';
  insert into public.journal_entry (account_id, company_id, fiscal_year_id, series, entry_date, concept, source_type)
  select a, emp, y.id, 1, v_dia, 'Inventado ESP7c', 'manual' from public.fiscal_year y where y.company_id = emp and v_dia between y.starts_on and y.ends_on returning id into v_e;
  delete from public.conta_erp10_cambio where company_id = emp;
  insert into public.conta_erp10_cambio (company_id, account_id, clave, tipo, fecha, numero, huella, estado, se_puede, con_permiso, pedido_en, primero_en)
  select emp, a, x.clave, x.tipo, v_dia + x.dias, x.clave, 'x', x.estado, x.puede, not x.puede, x.pedido, now() - interval '1 hour'
    from (values ('2026|9|1', 'cambiado', 0, 'visto', true, null::timestamptz), ('2026|9|2', 'borrado', 0, 'consultar', false, now()), ('2026|9|3', 'nuevo', -7, 'consultar', false, now()), ('2026|9|4', 'nuevo', -8, 'consultar', false, now())) x(clave, tipo, dias, estado, puede, pedido);
  select string_agg(x->>'clave', ' ' order by x->>'clave') into v from jsonb_array_elements(public.conta_erp10_cambios_pendientes(emp)->'igualar') x;
  if v is distinct from '2026|9|1 2026|9|2 2026|9|3 2026|9|4' then raise exception 'PRUEBA ESP7c · 1: sin nada saliendo no tocan los cuatro: %', v; end if;

  insert into public.conta_erp10_envio (account_id, company_id, entry_id, clase, estado, quien_nombre) values (a, emp, v_e, 'asiento', 'enviando', 'Prueba ESP7c');
  select string_agg(x->>'clave', ' ' order by x->>'clave') into v from jsonb_array_elements(public.conta_erp10_cambios_pendientes(emp)->'igualar') x;
  if v is distinct from '2026|9|1 2026|9|2 2026|9|4' then raise exception 'PRUEBA ESP7c · 2: con un asiento saliendo tenían que tocar los tres que no pueden ser él: %', v; end if;
  -- Uno que se quedó a medias hace más de media hora ya no frena.
  update public.conta_erp10_envio set cambiado_en = now() - interval '31 minutes' where entry_id = v_e;
  if jsonb_array_length(public.conta_erp10_cambios_pendientes(emp)->'igualar') <> 4 then raise exception 'PRUEBA ESP7c · 3: uno a medias de hace media hora sigue frenando.'; end if;
  raise notice 'PRUEBA ESP7c: mientras sale algo a ERP10, solo espera lo que podría ser eso. OK';
end $$;
\i supabase/vuelta-atras/20261223T1400_1udvoo_esp7c_mientras_sale.down.sql
do $$ begin
  update public.conta_erp10_envio set cambiado_en = now() where company_id = 'c0e20000-0000-4000-8000-0000000000e2' and estado = 'enviando';
  if jsonb_array_length(public.conta_erp10_cambios_pendientes('c0e20000-0000-4000-8000-0000000000e2')->'igualar') <> 0 then raise exception 'PRUEBA ESP7c · 4: la vuelta atrás no deja la de antes.'; end if;
  raise notice 'PRUEBA ESP7c · 4: la vuelta atrás. OK';
end $$;
rollback;
