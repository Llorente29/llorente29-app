-- supabase/staging/sql/20261214_act1_actividad_prueba.sql
--
-- SOLO STAGING. Prueba del ACT1 (20261214T2245 y 20261214T2246), que el ensayo de staging pone delante en la misma sesión.
-- Todo en una transacción con ROLLBACK: staging no cambia. La 2245 solo añade public.invoice_series.actividad_id,
-- public.conta_servicio.actividad_id y la función public.conta_tarifa_servicio_actividad; la 2246 quita la 722 mal creada de una empresa de producción, que en staging no está.
-- Todo inventado (T11). Por sus caminos:
--   1. Una serie y un servicio con su actividad; la actividad se borra y los dos se quedan sin ella (no apuntan a nada).
--   1b. La función de la ficha del servicio (como el usuario de la cuenta): pone y quita la actividad; la de otra empresa, no.
--   2. La 2246 en una base sin esa fila: no hace nada y lo dice.
--   2b. Con la fila: la vuelta atrás de la 2246 la devuelve igual, y la 2246 la quita.
--   2c. La 0415 sin la autónoma no hace nada; con ella, pone la actividad 2 de ERP10 en sus series 1 y 2 sin actividad, no
--       toca la 3 (ya con otra) ni la 4 (no es de las suyas), y su vuelta atrás las deja como estaban.
--   3. Las vueltas atrás: fuera las dos columnas.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA ACT1: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invoice_series' and column_name = 'actividad_id')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_servicio' and column_name = 'actividad_id') then
    raise exception 'PRUEBA ACT1 · 0: falta la 20261214T2245 delante.';
  end if;
end $$;
set local statement_timeout = '60s';

-- 1 · Serie y servicio con su actividad; se borra la actividad y se quedan sin ella
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  emp constant uuid := 'ac710000-0000-4000-8000-0000000000e1'; act constant uuid := 'ac710000-0000-4000-8000-0000000000a1';
  ser constant uuid := 'ac710000-0000-4000-8000-0000000000f1'; srv constant uuid := 'ac710000-0000-4000-8000-0000000000f2';
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (emp, a, 'AUTONOMO DE PRUEBA ACT1', '00000000T', 'nif_es', 'self_employed', true);
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, started_on)
  values (act, a, emp, 'professional', 'ACTIVIDAD DE PRUEBA ACT1', true, '2020-01-01');
  insert into public.invoice_series (id, account_id, company_id, code, name, doc_type, actividad_id) values (ser, a, emp, 'T', 'Serie de prueba ACT1', 'invoice', act);
  insert into public.conta_servicio (id, account_id, company_id, clave, nombre, forma, actividad_id) values (srv, a, emp, 'prueba act1', 'Servicio de prueba ACT1', 'fijo_mes', act);
  if (select actividad_id from public.invoice_series where id = ser) <> act or (select actividad_id from public.conta_servicio where id = srv) <> act then
    raise exception 'PRUEBA ACT1 · 1: la serie o el servicio no guardan su actividad.';
  end if;
  delete from public.company_activity where id = act;
  if (select actividad_id from public.invoice_series where id = ser) is not null or (select actividad_id from public.conta_servicio where id = srv) is not null then
    raise exception 'PRUEBA ACT1 · 1: borrada la actividad, la serie o el servicio siguen apuntándola.';
  end if;
  raise notice 'ACT1 · 1 · serie y servicio con su actividad; borrada la actividad, se quedan sin ella ✓';
end $$;

-- 1b · La función de la ficha del servicio, como el usuario de la cuenta: pone y quita la actividad; la de otra empresa, no
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0';
  emp constant uuid := 'ac710000-0000-4000-8000-0000000000e1'; act constant uuid := 'ac710000-0000-4000-8000-0000000000a2';
  otra constant uuid := 'ac710000-0000-4000-8000-0000000000e2'; actOtra constant uuid := 'ac710000-0000-4000-8000-0000000000a3';
begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values (otra, a, 'OTRO AUTONOMO DE PRUEBA ACT1', 'B00000000', 'nif_es', 'self_employed', true);
  insert into public.company_activity (id, account_id, company_id, kind, description, is_main, started_on, erp10_number)
  values (act, a, emp, 'business', 'TRANSPORTE DE PRUEBA ACT1', false, '2024-04-24', 4), (actOtra, a, otra, 'professional', 'DE OTRA EMPRESA ACT1', true, '2020-01-01', null);
end $$;
select set_config('request.jwt.claims', '{"sub":"c0e20000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare emp constant uuid := 'ac710000-0000-4000-8000-0000000000e1'; srv constant uuid := 'ac710000-0000-4000-8000-0000000000f2'; r jsonb;
begin
  r := public.conta_tarifa_servicio_actividad(emp, srv, 'ac710000-0000-4000-8000-0000000000a2');
  if r->>'frase' <> 'Servicio de prueba ACT1 va a la actividad 4 · TRANSPORTE DE PRUEBA ACT1: las facturas con este servicio irán a ella en los libros y en el 130.' then raise exception 'PRUEBA ACT1 · 1b: la frase no es la esperada: %', r; end if;
  begin
    perform public.conta_tarifa_servicio_actividad(emp, srv, 'ac710000-0000-4000-8000-0000000000a3');
    raise exception 'PRUEBA ACT1 · 1b: ha dejado poner la actividad de otra empresa.';
  exception when sqlstate '22023' then null;
  end;
  r := public.conta_tarifa_servicio_actividad(emp, srv, null);
  if r->>'frase' not like 'Servicio de prueba ACT1: sin actividad.%' then raise exception 'PRUEBA ACT1 · 1b: quitarla no dice lo esperado: %', r; end if;
  raise notice 'ACT1 · 1b · la ficha del servicio: pone y quita la actividad, y la de otra empresa no ✓';
end $$;
reset role;

-- 2 · La 2246 sin la fila: no hace nada (y la 0415 sin la autónoma, tampoco)
\i supabase/migrations/20261214T2246_act1_quitar_la_722_mal_creada.sql
\i supabase/migrations/20261216T0415_act1_series_de_la_autonoma_a_gestorias.sql
do $$ begin
  if exists (select 1 from public.company_activity where id = '717ea5fd-0428-4cc2-9b0f-b06bc6a0529a') then raise exception 'PRUEBA ACT1 · 2: la 722 está en staging.'; end if;
  raise notice 'ACT1 · 2 · la 2246 en una base sin la 722 mal creada: no hace nada ✓';
end $$;

-- 2b · Con la fila (una empresa inventada con el id de la autónoma, solo dentro de este ROLLBACK): la vuelta atrás de la 2246 la
-- da de alta igual, y la 2246, sin nada colgando, la quita. (Que pare si cuelga algo se probó en local, en la base de
-- scripts/staging/base-local.sh: aquí un error cortaría el run.)
do $$ begin
  insert into public.company (id, account_id, legal_name, tax_id, tax_id_type, entity_kind, is_active)
  values ('dc43e21d-2992-4eb3-a378-c867f86d6644', 'c0e20000-0000-4000-8000-0000000000e0', 'AUTONOMA DE PRUEBA ACT1', 'J00000000', 'nif_es', 'self_employed', true);
  -- En una base a la que aún no ha llegado el FIX2, la tabla que la 2246 también mira (sin filas: no cambia nada).
  if to_regclass('public.conta_estimacion_personal_mes') is null then create table public.conta_estimacion_personal_mes (actividad_id uuid); end if;
end $$;
\i supabase/vuelta-atras/20261214T2246_act1_quitar_la_722_mal_creada.down.sql
do $$
declare v public.company_activity;
begin
  select * into v from public.company_activity where id = '717ea5fd-0428-4cc2-9b0f-b06bc6a0529a';
  if v.id is null or v.iae_code <> '2_722' or v.erp10_number is not null or v.ended_on <> date '2026-11-06' or v.description <> 'Gestoria' then
    raise exception 'PRUEBA ACT1 · 2b: la vuelta atrás no la ha dado de alta igual: %', row_to_json(v);
  end if;
end $$;
\i supabase/migrations/20261214T2246_act1_quitar_la_722_mal_creada.sql
do $$ begin
  if exists (select 1 from public.company_activity where id = '717ea5fd-0428-4cc2-9b0f-b06bc6a0529a') then raise exception 'PRUEBA ACT1 · 2b: sin nada colgando, la 2246 no la ha quitado.'; end if;
  raise notice 'ACT1 · 2b · la vuelta atrás de la 2246 la devuelve igual, y la 2246 sin nada colgando la quita ✓';
end $$;

-- 2c · La 0415 con la autónoma (la inventada de 2b, con el id de la de producción, solo dentro de este ROLLBACK): sus
-- actividades 2 (799, profesional) y 4 (transporte), y sus series 1 y 2 sin actividad, la 3 ya con la 4 y una 4 que no es
-- de las que pone.
do $$
declare a constant uuid := 'c0e20000-0000-4000-8000-0000000000e0'; emp constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
begin
  insert into public.company_activity (id, account_id, company_id, kind, iae_code, description, is_main, started_on, erp10_number) values
    ('ac710000-0000-4000-8000-0000000000b2', a, emp, 'professional', '2_799', 'GESTORIAS DE PRUEBA ACT1', true, '2018-01-01', 2),
    ('ac710000-0000-4000-8000-0000000000b4', a, emp, 'business', '1_722', 'TRANSPORTE DE PRUEBA ACT1', false, '2024-04-24', 4);
  insert into public.invoice_series (id, account_id, company_id, code, name, doc_type, actividad_id) values
    ('ac710000-0000-4000-8000-0000000000c1', a, emp, '1', 'Serie 1 de prueba ACT1', 'invoice', null),
    ('ac710000-0000-4000-8000-0000000000c2', a, emp, '2', 'Serie 2 de prueba ACT1', 'invoice', null),
    ('ac710000-0000-4000-8000-0000000000c3', a, emp, '3', 'Serie 3 de prueba ACT1', 'invoice', 'ac710000-0000-4000-8000-0000000000b4'),
    ('ac710000-0000-4000-8000-0000000000c4', a, emp, '4', 'Serie 4 de prueba ACT1', 'invoice', null);
end $$;
\i supabase/migrations/20261216T0415_act1_series_de_la_autonoma_a_gestorias.sql
do $$
declare r text;
begin
  select string_agg(code || '=' || coalesce(right(actividad_id::text, 2), '-'), ' ' order by code) into r
    from public.invoice_series where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  if r <> '1=b2 2=b2 3=b4 4=-' then raise exception 'PRUEBA ACT1 · 2c: la 0415 no ha dejado las series como se espera (1 y 2 a la 2, la 3 con la suya, la 4 sin tocar): %', r; end if;
end $$;
\i supabase/vuelta-atras/20261216T0415_act1_series_de_la_autonoma_a_gestorias.down.sql
do $$
declare r text;
begin
  select string_agg(code || '=' || coalesce(right(actividad_id::text, 2), '-'), ' ' order by code) into r
    from public.invoice_series where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  if r <> '1=- 2=- 3=b4 4=-' then raise exception 'PRUEBA ACT1 · 2c: la vuelta atrás de la 0415 no las ha dejado como estaban: %', r; end if;
  raise notice 'ACT1 · 2c · la 0415 pone la actividad 2 en las series 1 y 2 sin actividad, respeta la 3 y la 4, y su vuelta atrás las deja como estaban ✓';
end $$;

-- 3 · La vuelta atrás
\i supabase/vuelta-atras/20261214T2245_act1_actividad_de_serie_y_servicio.down.sql
do $$ begin
  if to_regprocedure('public.conta_tarifa_servicio_actividad(uuid,uuid,uuid)') is not null then raise exception 'PRUEBA ACT1 · 3: la vuelta atrás ha dejado la función.'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name in ('invoice_series', 'conta_servicio') and column_name = 'actividad_id') then
    raise exception 'PRUEBA ACT1 · 3: la vuelta atrás ha dejado alguna columna.';
  end if;
  raise notice 'ACT1 · 3 · la vuelta atrás: fuera las dos columnas ✓';
end $$;
select 'PRUEBA ACT1: todo en verde' as resultado;

rollback;
