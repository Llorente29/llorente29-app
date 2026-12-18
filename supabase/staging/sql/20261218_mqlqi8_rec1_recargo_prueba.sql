-- supabase/staging/sql/20261218_mqlqi8_rec1_recargo_prueba.sql
--
-- SOLO STAGING O LOCAL. Prueba del REC1 (20261218T0700_mqlqi8_rec1_recargo_configurable). Todo en una transacción con ROLLBACK.
-- Con una cuenta y una empresa inventadas (T11). Nombra lo nuevo: public._conta_recargo_cent(uuid),
-- public.conta_recargo_devuelto_cent(uuid), public.conta_recobro_recargo_guardar(uuid,integer,text).
--   1. Sin ajuste: el recargo es el de serie (200) y conta_impagados lo dice en ajustes.recargo_cent.
--   2. Con 350: la empresa lo da y conta_impagados lo dice; la otra empresa de la cuenta sigue en 200.
--   3. Con 0: sin recargo (0 es un valor, no «nulo»).
--   4. Fuera de 0–2000: la base lo rechaza (la restricción); y guardar sin ser administrador, también.
--   5. Las funciones que cambian ya no llevan el 200 escrito: usan el de la empresa.

\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA REC1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public._conta_recargo_cent(uuid)') is null then raise exception 'PRUEBA REC1 · 0: falta la 0700 delante.'; end if;
end $$;
set local statement_timeout = '120s';

do $$
declare
  a uuid := 'f3a00000-0000-4000-8000-000000000001'; e uuid := 'f3a00000-0000-4000-8000-000000000002'; e2 uuid := 'f3a00000-0000-4000-8000-000000000003';
  j jsonb; k int; m text;
begin
  insert into public.accounts (id, name, slug) values (a, 'Cuenta de prueba REC1', 'prueba-rec1');
  insert into public.company (id, account_id, legal_name) values (e, a, 'Gestoría de Prueba REC1'), (e2, a, 'Otra Gestoría de Prueba REC1');

  -- 1 · Sin ajuste
  if public._conta_recargo_cent(e) <> 200 then raise exception 'REC1 · 1: sin ajuste debería ser 200, es %', public._conta_recargo_cent(e); end if;
  j := public.conta_impagados(e, current_date);
  if (j -> 'ajustes' ->> 'recargo_cent')::int <> 200 then raise exception 'REC1 · 1: conta_impagados dice %', j -> 'ajustes'; end if;

  -- 2 · Con 350 (la empresa), la otra sigue en 200
  insert into public.conta_recobro_ajuste (company_id, account_id, recargo_cent) values (e, a, 350);
  if public._conta_recargo_cent(e) <> 350 then raise exception 'REC1 · 2: debería ser 350'; end if;
  if public._conta_recargo_cent(e2) <> 200 then raise exception 'REC1 · 2: la otra empresa debería seguir en 200'; end if;
  j := public.conta_impagados(e, current_date);
  if (j -> 'ajustes' ->> 'recargo_cent')::int <> 350 then raise exception 'REC1 · 2: conta_impagados dice %', j -> 'ajustes'; end if;
  if public.conta_recargo_devuelto_cent(e) <> 350 then raise exception 'REC1 · 2: el lector dice otra cosa'; end if;

  -- 3 · Con 0: sin recargo
  update public.conta_recobro_ajuste set recargo_cent = 0 where company_id = e;
  if public._conta_recargo_cent(e) <> 0 then raise exception 'REC1 · 3: 0 es un valor, no nulo'; end if;

  -- 4 · Fuera de rango, rechazado
  begin
    update public.conta_recobro_ajuste set recargo_cent = 2500 where company_id = e;
    raise exception 'REC1 · 4: 2500 no debería caber';
  exception when check_violation then null; end;
  begin
    update public.conta_recobro_ajuste set recargo_cent = -1 where company_id = e;
    raise exception 'REC1 · 4: -1 no debería caber';
  exception when check_violation then null; end;
  -- Sin sesión de administrador no se guarda.
  begin
    perform public.conta_recobro_recargo_guardar(e, 300, 'Persona de prueba');
    raise exception 'REC1 · 4: guardar sin ser administrador debería fallar';
  exception when sqlstate 'P0002' or sqlstate '42501' then null; end;
end $$;

-- 5 · Las funciones ya no llevan el 200 fijo
do $$
declare f text;
begin
  for f in select unnest(array['public.conta_recibos_control_igualar(uuid,text)', 'public.conta_cruce_otra_empresa(uuid)', 'public.conta_recibos_cobros(uuid,text)']) loop
    if pg_get_functiondef(f::regprocedure) ~ 'v_recargo\s+constant\s+int\s*:=\s*200' or pg_get_functiondef(f::regprocedure) ~ '200 recargo' then raise exception 'REC1 · 5: % sigue con el 200 fijo', f; end if;
    if pg_get_functiondef(f::regprocedure) !~ '_conta_recargo_cent\((p_company|d\.company_id)\)' then raise exception 'REC1 · 5: % no usa el de la empresa', f; end if;
  end loop;
  -- El cruce suma el recargo de la empresa dueña de cada cuota, no el de la que cobra.
  if pg_get_functiondef('public.conta_cruce_otra_empresa(uuid)'::regprocedure) !~ '_conta_recargo_cent\(d\.company_id\)' then raise exception 'REC1 · 5: el cruce no usa el de cada empresa'; end if;
  if pg_get_functiondef('public.conta_impagados(uuid,date)'::regprocedure) !~ 'recargo_cent' then raise exception 'REC1 · 5: conta_impagados no dice el recargo'; end if;
end $$;

select 'REC1 · prueba en verde' as resultado;
rollback;
