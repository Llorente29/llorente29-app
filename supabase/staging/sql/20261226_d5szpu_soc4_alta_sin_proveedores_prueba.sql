-- supabase/staging/sql/20261226_d5szpu_soc4_alta_sin_proveedores_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261226T1420 (crear una sociedad ya no enlaza y borra los proveedores del despacho) y de su vuelta atrás, con \i dentro de la transacción
-- y ROLLBACK: staging no cambia. Datos INVENTADOS (T11), en la asesoría de la semilla P01, con 300 proveedores inventados.
-- Lo que cambia: public.company_chart_activate y public.conta_alta_sociedad_empresa.
--   1. La misma sociedad, creada con la función de antes y con la nueva: el mismo plan y los mismos enlaces, ninguno de proveedor. Y sin pasar por ellos.
--   2. Activar el plan con cuenta común (true) o con una subcuenta por proveedor (false), como hasta ahora: un enlace por proveedor.
--   3. Aplicarla dos veces no cambia nada, los permisos siguen igual, y la vuelta atrás deja las dos como estaban.
--
-- sin usuario: lo del alta lo llama el servidor, como service_role, dentro del bloque.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA d5szpu: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA d5szpu: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
set local statement_timeout = '180s';

create function pg_temp.huella() returns text language sql as $f$
  select md5(pg_get_functiondef('public.company_chart_activate(uuid,boolean,text)'::regprocedure)) || md5(pg_get_functiondef('public.conta_alta_sociedad_empresa(uuid,uuid,jsonb)'::regprocedure)) $f$;
-- Si esta base ya la tiene, se empieza por como estaban.
do $$ begin
  if exists (select 1 from public.funcion_respaldo where migracion = '20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores') then
    perform public._restaurar_funcion('public.conta_alta_sociedad_empresa(uuid,uuid,jsonb)', '20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores');
    perform public._restaurar_funcion('public.company_chart_activate(uuid,boolean,text)', '20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores');
  end if;
end $$;
create temp table _d5 on commit drop as select pg_temp.huella() as antes, null::text as despues, null::text as empresa, null::text as planes;

delete from public.conta_alta_sociedad;
insert into public.supplier (account_id, name) select 'd5ac0000-0000-4000-8000-0000000000a0', 'PROVEEDOR INVENTADO d5szpu ' || g from generate_series(1, 300) g;

-- Crea la sociedad como el servidor, devuelve lo que ha quedado y la deshace. `p_pasa`: cuántos enlaces de proveedor llegan a escribirse por el camino.
create temp table _paso (n int) on commit drop;
create function pg_temp.apunta() returns trigger language plpgsql as $f$ begin insert into _paso values (1); return new; end $f$;
create trigger zz_d5szpu_apunta after insert on public.company_account_link for each row when (new.entity = 'supplier') execute function pg_temp.apunta();
create function pg_temp.crear(out p_queda text, out p_pasa int) language plpgsql as $f$
declare v_c uuid; begin
  begin
    insert into public.conta_despacho_empresa (account_id, codigo, erp10) values ('d5ac0000-0000-4000-8000-0000000000a0', '99402', '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA d5szpu","contabilidad":"general"}');
    insert into public.conta_alta_sociedad (id, account_id, codigo, orden, estado, paso, turno, reservada_en, inicio, ejercicios, ficha, comprobacion, ok_por, ok_por_nombre, ok_texto)
    values ('d5240000-0000-4000-8000-0000000000e1', 'd5ac0000-0000-4000-8000-0000000000a0', '99402', 1, 'en_curso', 'empresa', 'd5240000-0000-4000-8000-0000000000f1', now(), '2026-10-01', '{2025,2026}',
            '{"nif":"B00000000","nombre":"SOCIEDAD INVENTADA d5szpu","digitos":8}', '{"plan":"pymes"}', 'd5ac0000-0000-4000-8000-0000000000a1', 'Prueba', 'Prueba');
    set local role service_role;
    v_c := (public.conta_alta_sociedad_empresa('d5240000-0000-4000-8000-0000000000e1', 'd5240000-0000-4000-8000-0000000000f1')->>'company_id')::uuid;
    reset role;
    select (select count(*) from public.company_account a where a.company_id = v_c) || ' cuentas ' ||
           (select md5(string_agg(concat_ws('|', a.code, a.name, a.kind, a.status, a.is_common), ',' order by a.code)) from public.company_account a where a.company_id = v_c) || ' · ' ||
           (select count(*) from public.company_account_link l where l.company_id = v_c) || ' enlaces ' ||
           (select md5(string_agg(concat_ws('|', l.entity, l.entity_id, l.role, a.code), ',' order by l.entity, l.entity_id, l.role, a.code)) from public.company_account_link l join public.company_account a on a.id = l.company_account_id where l.company_id = v_c) || ' · ' ||
           (select count(*) from public.company_account_link l where l.company_id = v_c and l.entity = 'supplier') || ' de proveedor' into p_queda;
    select count(*) into p_pasa from _paso;
    raise exception using errcode = 'D5000';
  exception when sqlstate 'D5000' then null;
  end;
end $f$;
-- Los dos modos de siempre, en dos empresas inventadas que se deshacen.
create function pg_temp.planes() returns text language plpgsql as $f$
declare v text := ''; m boolean; begin
  foreach m in array array[true, false] loop
    begin
      insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, setup_step, setup_completed_at)
      values ('d5240000-0000-4000-8000-0000000000c1', 'd5ac0000-0000-4000-8000-0000000000a0', 'INVENTADA PLAN d5szpu', 'D00000000', 'nif_es', 'company', 'hecho', now());
      insert into public.company_tax_profile (account_id, company_id, tax_territory, chart_kind, account_digits, tax_forms)
      values ('d5ac0000-0000-4000-8000-0000000000a0', 'd5240000-0000-4000-8000-0000000000c1', 'peninsula_baleares', 'pymes', 8, array['303']);
      perform public.company_chart_activate('d5240000-0000-4000-8000-0000000000c1', m, 'Prueba');
      raise exception using errcode = 'D5000', message = (select count(*) || ' enlaces de proveedor en ' || count(distinct company_account_id) || ' cuentas; '
        from public.company_account_link where company_id = 'd5240000-0000-4000-8000-0000000000c1' and entity = 'supplier');
    exception when sqlstate 'D5000' then v := v || sqlerrm;
    end;
  end loop;
  return v;
end $f$;

-- 1 y 2 · Antes.
select set_config('request.jwt.claims', '{"sub":"d5ac0000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
do $$ declare r record; begin
  r := pg_temp.crear();
  if r.p_queda not like '%· 0 de proveedor' or r.p_pasa < 300 then raise exception 'PRUEBA d5szpu · 1: el punto de partida no es el que era: % (% por el camino)', r.p_queda, r.p_pasa; end if;
  update _d5 set empresa = r.p_queda, planes = pg_temp.planes();
end $$;

\i supabase/migrations/20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores.sql
update _d5 set despues = pg_temp.huella();
\i supabase/migrations/20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores.sql

do $$ declare r record; d record; v text; begin
  select * into d from _d5;
  r := pg_temp.crear();
  if r.p_queda is distinct from d.empresa then raise exception E'PRUEBA d5szpu · 1: la sociedad no queda igual.\nantes:   %\ndespués: %', d.empresa, r.p_queda; end if;
  if r.p_pasa <> 0 then raise exception 'PRUEBA d5szpu · 1: sigue enlazando % proveedores.', r.p_pasa; end if;
  raise notice 'PRUEBA d5szpu · 1: la sociedad queda igual (%), y ya no pasa por los proveedores. OK', r.p_queda;
  v := pg_temp.planes();
  if v is distinct from d.planes then raise exception 'PRUEBA d5szpu · 2: los modos de siempre cambian: «%» y era «%».', v, d.planes; end if;
  raise notice 'PRUEBA d5szpu · 2: con cuenta común y con subcuentas, como hasta ahora: %OK', v;
  if d.despues = d.antes or d.despues <> pg_temp.huella() then raise exception 'PRUEBA d5szpu · 3: no cambia, o la segunda vez vuelve a cambiar.'; end if;
  if has_function_privilege('authenticated', 'public.conta_alta_sociedad_empresa(uuid,uuid,jsonb)', 'execute') or not has_function_privilege('service_role', 'public.conta_alta_sociedad_empresa(uuid,uuid,jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.company_chart_activate(uuid,boolean,text)', 'execute') or has_function_privilege('anon', 'public.company_chart_activate(uuid,boolean,text)', 'execute') then
    raise exception 'PRUEBA d5szpu · 3: los permisos han cambiado.'; end if;
end $$;

-- 3 · La vuelta atrás. ------------------------------------------------------------------------------------------------------------
\i supabase/vuelta-atras/20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores.down.sql
do $$ begin
  if pg_temp.huella() is distinct from (select antes from _d5) then raise exception 'PRUEBA d5szpu · 3: la vuelta atrás no las deja como estaban.'; end if;
  raise notice 'PRUEBA d5szpu · 3: dos veces no cambia nada, los permisos siguen igual y la vuelta atrás las deja como estaban. OK';
end $$;
rollback;
