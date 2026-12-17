-- supabase/staging/sql/20261217_crmp1_leido_bandeja_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM P1 (20261217T1150_crmp1_leido_bandeja), que el ensayo pone
-- delante en la misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: las tablas
-- public.conta_crm_canal_leido y public.conta_crm_canal_leido_desde, y public.conta_crm_canal_leidos(uuid) y
-- public.conta_crm_canal_marcar_leido(uuid,uuid[],boolean).
--
-- En la cuenta A de la semilla C01 (a1 y a7) y la B (b1), con dos conversaciones de correo inventadas (T11). Por sus
-- CAMINOS: la primera lectura apunta el «desde» y no lo mueve después; marcar leída guarda su última entrada; marcar no
-- leída la deja así sin perder hasta dónde leyó; volver a marcar leída la limpia; lo de a1 no es lo de a7 (por
-- persona); la otra cuenta no lee ni marca nada; el anónimo no llega.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM P1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_canal_marcar_leido(uuid,uuid[],boolean)') is null then raise exception 'PRUEBA CRM P1 · 0: falta la 1150 delante.'; end if;
end $$;

-- 0 · Dos conversaciones de correo en la cuenta A, con su última entrada.
create temporary table crmp1 (k text primary key, ref uuid) on commit drop;
grant all on crmp1 to authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v uuid;
begin
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, estado, ultima_entrada_at)
  values (a, 'correo', 'p1.uno@ejemplo.invalid', 'Inventada Uno', 'sin_contestar', now() - interval '1 hour') returning id into v;
  insert into crmp1 values ('uno', v);
  insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, estado, ultima_entrada_at)
  values (a, 'correo', 'p1.dos@ejemplo.invalid', 'Inventada Dos', 'contestada', now() - interval '2 hours') returning id into v;
  insert into crmp1 values ('dos', v);
end $$;

set local role authenticated;

-- 1 · a7: la primera lectura apunta el «desde»; marcar leída, no leída y otra vez leída.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_uno uuid; v_dos uuid; j jsonb; v_desde timestamptz; v_n int;
        r record;
begin
  select ref into v_uno from crmp1 where k = 'uno'; select ref into v_dos from crmp1 where k = 'dos';
  j := public.conta_crm_canal_leidos(a);
  if j is null or j->>'desde' is null then raise exception 'PRUEBA CRM P1 · 1a: la primera lectura no apunta el «desde»: %', j; end if;
  if jsonb_array_length(j->'filas') <> 0 then raise exception 'PRUEBA CRM P1 · 1b: sin marcar nada ya hay filas: %', j; end if;
  v_desde := (j->>'desde')::timestamptz;
  if (public.conta_crm_canal_leidos(a)->>'desde')::timestamptz <> v_desde then raise exception 'PRUEBA CRM P1 · 1c: el «desde» se mueve.'; end if;

  v_n := public.conta_crm_canal_marcar_leido(a, array[v_uno, v_dos], true);
  if v_n <> 2 then raise exception 'PRUEBA CRM P1 · 1d: marcar leídas ha tocado % (esperaba 2).', v_n; end if;
  select * into r from public.conta_crm_canal_leido where conversacion_id = v_uno;
  if r.sin_leer or r.leido_hasta is distinct from (select ultima_entrada_at from public.conta_crm_canal_conversacion where id = v_uno) then
    raise exception 'PRUEBA CRM P1 · 1e: leída no guarda su última entrada: %', row_to_json(r);
  end if;

  perform public.conta_crm_canal_marcar_leido(a, array[v_uno], false);
  select * into r from public.conta_crm_canal_leido where conversacion_id = v_uno;
  if not r.sin_leer or r.leido_hasta is null then raise exception 'PRUEBA CRM P1 · 1f: no leída pierde lo leído o no queda sin leer: %', row_to_json(r); end if;
  j := public.conta_crm_canal_leidos(a);
  if jsonb_array_length(j->'filas') <> 2 or not exists (select 1 from jsonb_array_elements(j->'filas') f where f->>'id' = v_uno::text and (f->>'sin_leer')::boolean) then
    raise exception 'PRUEBA CRM P1 · 1g: la lectura no trae la no leída: %', j;
  end if;

  perform public.conta_crm_canal_marcar_leido(a, array[v_uno], true);
  if (select sin_leer from public.conta_crm_canal_leido where conversacion_id = v_uno) then raise exception 'PRUEBA CRM P1 · 1h: vuelve a leída y sigue sin leer.'; end if;

  -- Escribir a mano lo de otra persona: lo para la RLS.
  begin
    insert into public.conta_crm_canal_leido (user_id, account_id, conversacion_id) values ('c01a0000-0000-4000-8000-0000000000a1', a, v_dos);
    raise exception 'PRUEBA CRM P1 · 1i: a7 ha escrito lo leído de a1.';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 2 · a1 no ve lo de a7 (es por persona), y lo suyo empieza vacío.
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; j jsonb; v_n int;
begin
  j := public.conta_crm_canal_leidos(a);
  if jsonb_array_length(j->'filas') <> 0 then raise exception 'PRUEBA CRM P1 · 2a: a1 ve lo leído de a7: %', j; end if;
  select count(*) into v_n from public.conta_crm_canal_leido;
  if v_n <> 0 then raise exception 'PRUEBA CRM P1 · 2b: a1 lee % filas de otros.', v_n; end if;
end $$;

-- 3 · La otra cuenta (b1) no lee ni marca nada de la A.
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; v_uno uuid; v_n int;
begin
  select ref into v_uno from crmp1 where k = 'uno';
  if public.conta_crm_canal_leidos(a) is not null then raise exception 'PRUEBA CRM P1 · 3a: la otra cuenta lee lo de la A.'; end if;
  v_n := public.conta_crm_canal_marcar_leido(a, array[v_uno], false);
  if v_n <> 0 then raise exception 'PRUEBA CRM P1 · 3b: la otra cuenta ha marcado % de la A.', v_n; end if;
  select count(*) into v_n from public.conta_crm_canal_leido_desde where account_id = a;
  if v_n <> 0 then raise exception 'PRUEBA CRM P1 · 3c: la otra cuenta lee % «desde» de la A.', v_n; end if;
  if has_table_privilege('anon', 'public.conta_crm_canal_leido', 'select') then raise exception 'PRUEBA CRM P1 · 3d: el anónimo puede leer la tabla.'; end if;
  if has_function_privilege('anon', 'public.conta_crm_canal_marcar_leido(uuid,uuid[],boolean)', 'execute') then raise exception 'PRUEBA CRM P1 · 3e: el anónimo puede marcar.'; end if;
end $$;
select set_config('request.jwt.claims', '', true);
reset role;

rollback;
