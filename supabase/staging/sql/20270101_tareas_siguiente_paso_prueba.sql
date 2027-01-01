-- supabase/staging/sql/20270101_tareas_siguiente_paso_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba de 20270101T2130_gfzjvx_tareas_siguiente_paso, que el ensayo pone delante en la misma sesión.
-- Todo en ROLLBACK y con datos inventados. Cuenta A de la semilla C01 (administradora a1) y la B (b1).
-- Nombra lo que añade: public.conta_crm_tareas_siguiente_paso(uuid).
--   1. El primero sin hacer, por fases: la fase que empieza antes va antes, aunque su primer paso ya esté hecho.
--   2. Con todo hecho, sin pasos o con la tarea cerrada, no sale.
--   3. A cada persona (también a una empleada con menos alcance) le salen las mismas tareas que le deja ver la RLS, ni una más.
--   4. Otra cuenta no ve nada de esta, y anon no puede llamarla.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA TAR6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  if to_regprocedure('public.conta_crm_tareas_siguiente_paso(uuid)') is null then raise exception 'PRUEBA TAR6 · 0: falta la 20270101T2130 delante.'; end if;
end $$;
set local statement_timeout = '60s';
create temporary table sp (k text primary key, ref uuid) on commit drop;
grant all on sp to authenticated, anon;

set local session_replication_role = replica;  -- sin colas ni avisos: se escribe lo justo
do $$
declare
  a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
  v uuid;
begin
  insert into public.conta_crm_tarea (account_id, titulo) values (a, 'Con fases') returning id into v;
  insert into sp values ('fases', v);
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, lista, orden, texto, hecho_at) values
    (a, v, 'Primera', 1, 'Primera uno', now()), (a, v, 'Segunda', 2, 'Segunda uno', null), (a, v, 'Primera', 3, 'Primera dos', null);
  insert into public.conta_crm_tarea (account_id, titulo, responsable_id, creada_por) values (a, 'La lleva una empleada', 'c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-0000000000a1') returning id into v;
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, orden, texto) values (a, v, 1, 'Solo de quien la ve');
  insert into public.conta_crm_tarea (account_id, titulo) values (a, 'Todo hecho') returning id into v;
  insert into sp values ('no_hecho', v);
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, orden, texto, hecho_at) values (a, v, 1, 'Ya está', now());
  insert into public.conta_crm_tarea (account_id, titulo) values (a, 'Sin pasos') returning id into v;
  insert into sp values ('no_sin_pasos', v);
  insert into public.conta_crm_tarea (account_id, titulo, estado, hecha_at) values (a, 'Cerrada', 'hecha', now()) returning id into v;
  insert into sp values ('no_cerrada', v);
  insert into public.conta_crm_tarea_punto (account_id, tarea_id, orden, texto) values (a, v, 1, 'Quedó sin hacer');
end $$;
set local session_replication_role = origin;

create function pg_temp.mirar() returns text language sql as $$
  select coalesce(string_agg(h.k || '=' || x.value, ' ' order by h.k), '')
    from jsonb_each_text(public.conta_crm_tareas_siguiente_paso('c01a0000-0000-4000-8000-00000000000a')) x join sp h on h.ref = x.key::uuid
$$;

select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
set local role authenticated;
do $$ declare s text := pg_temp.mirar(); begin
  if s is distinct from 'fases=Primera dos' then raise exception 'PRUEBA TAR6 · 1 y 2: esperaba «fases=Primera dos» y sale «%».', s; end if;
end $$;
do $$
declare u uuid; suyas text; visibles text;
begin
  foreach u in array array['c01a0000-0000-4000-8000-0000000000a1', 'c01a0000-0000-4000-8000-0000000000a6', 'c01a0000-0000-4000-8000-0000000000a7']::uuid[] loop
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
    select string_agg(k, ',' order by k) into suyas from jsonb_object_keys(public.conta_crm_tareas_siguiente_paso('c01a0000-0000-4000-8000-00000000000a')) k;
    select string_agg(distinct p.tarea_id::text, ',' order by p.tarea_id::text) into visibles
      from public.conta_crm_tarea_punto p join public.conta_crm_tarea t on t.id = p.tarea_id
     where t.account_id = 'c01a0000-0000-4000-8000-00000000000a' and t.hecha_at is null and t.archivado_at is null and p.hecho_at is null;
    if suyas is distinct from visibles then raise exception 'PRUEBA TAR6 · 3: a % le salen «%» y la RLS le deja ver «%».', u, suyas, visibles; end if;
  end loop;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', 'c01b0000-0000-4000-8000-0000000000b1', 'role', 'authenticated')::text, true);
do $$ begin
  if public.conta_crm_tareas_siguiente_paso('c01a0000-0000-4000-8000-00000000000a') <> '{}'::jsonb then raise exception 'PRUEBA TAR6 · 4: otra cuenta ve pasos de esta.'; end if;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.conta_crm_tareas_siguiente_paso(uuid)', 'execute') then raise exception 'PRUEBA TAR6 · 4: anon puede ejecutarla.'; end if;
end $$;
rollback;
