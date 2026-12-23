-- supabase/staging/sql/20261223_ca48ee_cuadre_por_turno_prueba.sql
--
-- SOLO STAGING (y una base local). Todo en una transacción con ROLLBACK, con la asesoría de la semilla P01 y datos INVENTADOS. Prueba de
-- 20261223T0740_ca48ee_cuadre_por_turno sobre public.conta_erp10_cuadre_reservar: el orden es (1) las que nunca se han cuadrado, (2) las que hace más noches,
-- (3) al final, la que ya ha fallado esta noche; la que ya cuadró esta noche no sale; dos pasadas y la vuelta atrás.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA por turno: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from public.accounts where id = 'd5ac0000-0000-4000-8000-0000000000a0' and tax_advisor_since is not null) then
    raise exception 'PRUEBA por turno: falta la asesoría de la semilla P01 (despacho). Pasa la semilla antes.';
  end if;
end $$;
create temp table _h as select md5(pg_get_functiondef('public.conta_erp10_cuadre_reservar(date,uuid)'::regprocedure)) h;
\i supabase/migrations/20261223T0740_ca48ee_cuadre_por_turno.sql
\i supabase/migrations/20261223T0740_ca48ee_cuadre_por_turno.sql
-- Solo cuentan las cinco de la prueba: lo que haya en esta base se deja fuera.
create or replace function public.conta_erp10_cuadre_por_cuadrar(p_noche date default null)
returns table (company_id uuid, account_id uuid, codigo_erp10 text, intentos integer) language sql stable security definer set search_path = public as $f$
  select c.id, c.account_id, right(c.tax_id, 4), coalesce(q.intento, 0)::int from public.company c
    left join public.conta_erp10_cuadre q on q.company_id = c.id and q.origen = 'noche' and q.noche = p_noche
   where c.legal_name like 'PRUEBA TURNO %' and (q.id is null or (q.estado = 'no_se_pudo' and q.intento < 3)) $f$;
do $$
declare d constant uuid := 'd5ac0000-0000-4000-8000-0000000000a0'; e uuid[] := '{}'; v uuid; i int; r jsonb; v_orden text := '';
begin
  for i in 1..5 loop
    insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
    values (('0000000' || i || '-0000-4000-8000-00000000ca48')::uuid, d, 'PRUEBA TURNO ' || i, 'X000007' || i || 'M', 'nif_es', 'self_employed', true) returning id into v;
    e := e || v;
  end loop;
  -- 1: anoche · 2: esta noche, ya cuadrada · 3: hace tres noches · 4: esta noche ha fallado · 5: nunca
  insert into public.conta_erp10_cuadre (account_id, company_id, noche, estado, motivo, intento) values
    (d, e[1], '2030-01-09', 'cuadra', null, 1), (d, e[2], '2030-01-10', 'cuadra', null, 1), (d, e[3], '2030-01-07', 'no_cuadra', null, 1), (d, e[4], '2030-01-10', 'no_se_pudo', 'prueba', 1);
  for i in 1..5 loop
    r := public.conta_erp10_cuadre_reservar('2030-01-10');
    exit when r is null;
    v_orden := v_orden || array_position(e, (r ->> 'company_id')::uuid);
  end loop;
  if v_orden <> '5314' then raise exception 'el orden es %, y debía ser 5314.', v_orden; end if;
end $$;
\i supabase/vuelta-atras/20261223T0740_ca48ee_cuadre_por_turno.down.sql
do $$ begin
  if (select h from _h) <> md5(pg_get_functiondef('public.conta_erp10_cuadre_reservar(date,uuid)'::regprocedure))
     and strpos(pg_get_functiondef('public.conta_erp10_cuadre_reservar(date,uuid)'::regprocedure), 'nulls first') > 0 then raise exception 'la vuelta atrás no la deja como estaba.'; end if;
end $$;
select 'PRUEBA cuadre por turno: bien' as resultado;
rollback;
