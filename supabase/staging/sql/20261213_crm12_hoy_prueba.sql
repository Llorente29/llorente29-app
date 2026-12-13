-- supabase/staging/sql/20261213_crm12_hoy_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CRM12 (20261213T0645_crm12_hoy), que el ensayo pone delante en la
-- misma sesión. Todo en una transacción con ROLLBACK. Nombra lo nuevo: public.conta_crm_hoy_fichas(uuid,text,integer,integer).
--
-- En la cuenta A de la semilla C01 (a1 administrador, a7 empleado), en un embudo propio de la prueba (uno › dos ›
-- gana), con siete fichas inventadas (T11). La cuenta puede tener otras fichas: se mide lo que AÑADEN las de la prueba
-- (antes y después, con la misma llamada) y se mira dónde salen las suyas.
--   H1 (a1)    en «dos» (2 días como mucho) desde hace 5 días, sin tarea         → parada
--   H2 (a7)    en «uno» (7 días por defecto) desde hace 10 días, sin tarea       → parada
--   H3 (nadie) en «uno» desde hace 20 días, CON una tarea abierta               → abierta, no parada
--   H4 (nadie) en «uno» desde hace 3 días                                       → abierta, no parada
--   H5 (a1)    en «gana» desde hace 40 días                                     → cerrada: ni abierta ni parada
--   H6 (nadie) copiada de Bitrix24: llegó ahora, pero en Bitrix24 se movió hace 30 días y la lleva el 9001 → parada
--   H7 (a1)    archivada, en «uno» desde hace 50 días                           → no cuenta
-- Por sus CAMINOS: como a1 «todos» (las 3 paradas, de la que menos lleva a la que más, con el reloj de Bitrix24 y su
-- responsable), como a1 «yo» (solo H1), como a7 «todos» (con su RLS: no ve H1), hacer la tarea de H3 la vuelve parada,
-- poner una tarea a H2 la quita, el tope de filas y que anon no la puede llamar.

begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CRM12: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_hoy_fichas(uuid,text,integer,integer)') is null then raise exception 'PRUEBA CRM12 · 0: falta la 0645 delante.'; end if;
  if to_regprocedure('public.conta_crm_aplicar_plantilla(uuid,text)') is null then raise exception 'PRUEBA CRM12 · 0: falta el núcleo (1830 y 1832).'; end if;
end $$;

create temp table _p (clave text primary key, id uuid) on commit drop;
create temp table _r (clave text primary key, j jsonb) on commit drop;
grant all on _p, _r to authenticated;

-- 0 · La preparación, como el servidor.
select public.conta_crm_aplicar_plantilla('c01a0000-0000-4000-8000-00000000000a', 'asesoria');
insert into public.conta_crm_rol (account_id, user_id, rol, equipo) values
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a1', 'administrador', null),
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a7', 'empleado', 'norte')
on conflict (account_id, user_id) do update set rol = excluded.rol, equipo = excluded.equipo;
insert into _p values ('embudo', public.conta_crm_crear_embudo('c01a0000-0000-4000-8000-00000000000a', 'prospecto', 'hoy_prueba', 'Prueba de Hoy',
  '[{"clave": "uno", "nombre": "Uno"}, {"clave": "dos", "nombre": "Dos", "dias_max": 2}, {"clave": "gana", "nombre": "Gana", "cierre": "ganado"}]'));
insert into _p select 'objeto', objeto_id from public.conta_crm_embudo where id = (select id from _p where clave = 'embudo');
insert into _p select p.clave, p.id from public.conta_crm_paso p where p.embudo_id = (select id from _p where clave = 'embudo');

-- 1 · Lo de antes (la misma llamada que después), como a1 y como a7.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into _r select 'antes_a1', public.conta_crm_hoy_fichas('c01a0000-0000-4000-8000-00000000000a', 'todos', 0, 200);
insert into _r select 'antes_a1_yo', public.conta_crm_hoy_fichas('c01a0000-0000-4000-8000-00000000000a', 'yo', 0, 200);
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
insert into _r select 'antes_a7', public.conta_crm_hoy_fichas('c01a0000-0000-4000-8000-00000000000a', 'todos', 0, 200);
reset role;
select set_config('request.jwt.claims', '', true);

-- 2 · Las fichas, como las dejaría la base. H6 entra como la copia (origen copia_bitrix), con su crudo.
insert into _p select f, gen_random_uuid() from unnest(array['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'h7']) f;
select set_config('conta_crm.origen', 'copia_bitrix', true);
insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, titulo, importe, responsable_id, origen, externo_crm, externo_id, archivado_at)
select (select id from _p where clave = f.f), 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'),
       (select id from _p where clave = 'embudo'), (select id from _p where clave = f.paso), 'Prospecto Inventado ' || f.f, f.importe, f.resp,
       'pantalla', f.ext, case when f.ext is not null then 'deal:990006' end, case when f.f = 'h7' then now() end
  from (values ('h1', 'dos', 100.00, 'c01a0000-0000-4000-8000-0000000000a1'::uuid, null::text),
               ('h2', 'uno', 20.00, 'c01a0000-0000-4000-8000-0000000000a7'::uuid, null),
               ('h3', 'uno', 3.00, null, null),
               ('h4', 'uno', null, null, null),
               ('h5', 'gana', 500.00, 'c01a0000-0000-4000-8000-0000000000a1'::uuid, null),
               ('h6', 'uno', 7.00, null, 'bitrix24'),
               ('h7', 'uno', 900.00, 'c01a0000-0000-4000-8000-0000000000a1'::uuid, null)) f(f, paso, importe, resp, ext);
update public.conta_crm_registro r set paso_desde = now() - x.dias * interval '1 day'
  from (values ('h1', 5), ('h2', 10), ('h3', 20), ('h4', 3), ('h5', 40), ('h7', 50)) x(f, dias)
 where r.id = (select id from _p where clave = x.f);
insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, datos, huella)
values ('c01a0000-0000-4000-8000-00000000000a', 'deal', '990006', '{"responsable": "9001"}',
        jsonb_build_object('MOVED_TIME', to_char((now() - interval '30 days') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"')), 'prueba-crm12');
select set_config('conta_crm.origen', '', true);
insert into _p values ('t3', gen_random_uuid());
insert into public.conta_crm_tarea (id, account_id, registro_id, titulo, vence_at)
values ((select id from _p where clave = 't3'), 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'h3'), 'Llamar (mañana)', now() + interval '1 day');

-- 3 · Lo de después.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into _r select 'a1', public.conta_crm_hoy_fichas('c01a0000-0000-4000-8000-00000000000a', 'todos', 0, 200);
insert into _r select 'a1_yo', public.conta_crm_hoy_fichas('c01a0000-0000-4000-8000-00000000000a', 'yo', 0, 200);
insert into _r select 'a1_uno', public.conta_crm_hoy_fichas('c01a0000-0000-4000-8000-00000000000a', 'todos', 0, 1);
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
insert into _r select 'a7', public.conta_crm_hoy_fichas('c01a0000-0000-4000-8000-00000000000a', 'todos', 0, 200);
reset role;
select set_config('request.jwt.claims', '', true);

do $$
declare
  a jsonb := (select j from _r where clave = 'a1'); a0 jsonb := (select j from _r where clave = 'antes_a1');
  y jsonb := (select j from _r where clave = 'a1_yo'); y0 jsonb := (select j from _r where clave = 'antes_a1_yo');
  e jsonb := (select j from _r where clave = 'a7'); e0 jsonb := (select j from _r where clave = 'antes_a7');
  v_mias text[]; v_h6 jsonb;
begin
  -- a1, todos: añade 5 abiertas (H1, H2, H3, H4 y H6), 130 € y 3 paradas.
  if (a ->> 'abiertas')::int - (a0 ->> 'abiertas')::int <> 5 then raise exception 'PRUEBA CRM12 · 3: a1 tendría que ver 5 abiertas más (%).', a; end if;
  if (a ->> 'importe')::numeric - (a0 ->> 'importe')::numeric <> 130.00 then raise exception 'PRUEBA CRM12 · 3: en juego tendría que subir 130 € (%).', a; end if;
  if (a ->> 'parados')::int - (a0 ->> 'parados')::int <> 3 then raise exception 'PRUEBA CRM12 · 3: a1 tendría que ver 3 paradas más (%).', a; end if;
  select array_agg(c.clave order by o.n) into v_mias
    from jsonb_array_elements(a -> 'filas') with ordinality o(f, n) join _p c on c.id = (o.f ->> 'id')::uuid;
  if v_mias is distinct from array['h1', 'h2', 'h6'] then
    raise exception 'PRUEBA CRM12 · 3: las paradas de la prueba tendrían que salir H1, H2, H6 (la que menos lleva arriba): %', v_mias;
  end if;
  select f into v_h6 from jsonb_array_elements(a -> 'filas') f where (f ->> 'id')::uuid = (select id from _p where clave = 'h6');
  if v_h6 ->> 'responsable_bitrix' <> '9001' or v_h6 ->> 'externo_crm' <> 'bitrix24' or v_h6 ->> 'paso' <> 'Uno'
     or (v_h6 ->> 'parada_desde')::timestamptz > now() - interval '29 days' then
    raise exception 'PRUEBA CRM12 · 3: H6 tendría que llevar el reloj y el responsable de Bitrix24: %', v_h6;
  end if;
  -- a1, yo: solo H1 (H5 está cerrada y H7 archivada).
  if (y ->> 'parados')::int - (y0 ->> 'parados')::int <> 1 or (y ->> 'abiertas')::int - (y0 ->> 'abiertas')::int <> 1 then
    raise exception 'PRUEBA CRM12 · 3: «yo» de a1 tendría que añadir solo H1 (%).', y;
  end if;
  -- a7, todos, con su RLS: lo suyo y lo sin dueño (H2, H3, H4, H6), no H1.
  if (e ->> 'abiertas')::int - (e0 ->> 'abiertas')::int <> 4 or (e ->> 'parados')::int - (e0 ->> 'parados')::int <> 2 then
    raise exception 'PRUEBA CRM12 · 3: a7 tendría que ver 4 abiertas y 2 paradas más (%).', e;
  end if;
  if exists (select 1 from jsonb_array_elements(e -> 'filas') f where (f ->> 'id')::uuid = (select id from _p where clave = 'h1')) then
    raise exception 'PRUEBA CRM12 · 3: a7 ve la ficha de a1.';
  end if;
  -- El tope de filas.
  if jsonb_array_length((select j from _r where clave = 'a1_uno') -> 'filas') <> 1 then raise exception 'PRUEBA CRM12 · 3: con límite 1 sale más de una fila.'; end if;
  if has_function_privilege('anon', 'public.conta_crm_hoy_fichas(uuid,text,integer,integer)', 'execute') then
    raise exception 'PRUEBA CRM12 · 3: anon puede llamar a conta_crm_hoy_fichas.';
  end if;
end $$;

-- 4 · Hacer la tarea de H3 la deja parada; poner una tarea a H2 la quita.
update public.conta_crm_tarea set estado = 'hecha', hecha_at = now() where id = (select id from _p where clave = 't3');
insert into public.conta_crm_tarea (account_id, registro_id, titulo, vence_at, responsable_id)
values ('c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'h2'), 'Siguiente paso', now() + interval '1 day', 'c01a0000-0000-4000-8000-0000000000a7');
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
insert into _r select 'a1_tras', public.conta_crm_hoy_fichas('c01a0000-0000-4000-8000-00000000000a', 'todos', 0, 200);
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare v_mias text[];
begin
  select array_agg(c.clave order by o.n) into v_mias
    from jsonb_array_elements((select j from _r where clave = 'a1_tras') -> 'filas') with ordinality o(f, n) join _p c on c.id = (o.f ->> 'id')::uuid;
  if v_mias is distinct from array['h1', 'h3', 'h6'] then
    raise exception 'PRUEBA CRM12 · 4: tras hacer la tarea de H3 y poner una a H2, tendrían que salir H1, H3, H6: %', v_mias;
  end if;
end $$;

rollback;
