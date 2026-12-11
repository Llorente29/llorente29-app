-- scripts/crm/tareas-carga-local.sql
--
-- CRM05 · Prueba de carga de las tareas y los comentarios, SOLO EN LA BASE LOCAL del W09 (scripts/staging/base-local.sh)
-- con el núcleo y la 2010 aplicados. Nunca en staging ni en producción (transacción con ROLLBACK).
--
--   psql -X -d staging_local -f scripts/crm/tareas-carga-local.sql
--
-- En la cuenta A de la semilla C01, inventado (T11): 100.000 tareas (1 de cada 3 de a7, el resto de otros), con sus
-- líneas de sistema (las escribe el disparador), 2 puntos cada una, 20.000 personas (a7 colabora u observa) y 200.000
-- comentarios; 2.000 conversaciones con 3 notas cada una. Mide como a7 (empleado, con RLS), 10 veces cada consulta, y
-- para si la más lenta pasa del objetivo:
--   · «Lo hago», «Observo» y «Todas» (500 filas): menos de 500 ms;
--   · el chat de una tarea (100 comentarios) y las cifras sin leer de 50 conversaciones: menos de 100 ms;
--   · leer conta_crm_tarea con su RLS (contar las que ve): menos de 300 ms.
\set ON_ERROR_STOP 1
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'CARGA CRM05: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;
insert into public.conta_crm_rol (account_id, user_id, rol, equipo) values
  ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a7', 'empleado', 'norte')
on conflict (account_id, user_id) do update set rol = excluded.rol, equipo = excluded.equipo;

insert into public.conta_crm_tarea (account_id, titulo, responsable_id, vence_at, prioridad, creada_por)
select 'c01a0000-0000-4000-8000-00000000000a', 'Tarea inventada ' || n,
       case n % 3 when 0 then 'c01a0000-0000-4000-8000-0000000000a7'::uuid when 1 then 'c01a0000-0000-4000-8000-0000000000a6'::uuid
                  else 'c01a0000-0000-4000-8000-0000000000a1'::uuid end,
       now() + (n % 60 - 20) * interval '1 day', (n % 5)::smallint, 'c01a0000-0000-4000-8000-0000000000a1'
  from generate_series(1, 100000) n;
insert into public.conta_crm_tarea_punto (account_id, tarea_id, texto, orden)
select t.account_id, t.id, 'Punto ' || k, k from public.conta_crm_tarea t cross join generate_series(1, 2) k
 where t.account_id = 'c01a0000-0000-4000-8000-00000000000a' and t.titulo like 'Tarea inventada %';
insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel)
select t.id, 'c01a0000-0000-4000-8000-0000000000a7', t.account_id, case when random() < 0.5 then 'colaborador' else 'observador' end
  from public.conta_crm_tarea t
 where t.account_id = 'c01a0000-0000-4000-8000-00000000000a' and t.titulo like 'Tarea inventada %' and t.responsable_id <> 'c01a0000-0000-4000-8000-0000000000a7'
 limit 20000
on conflict do nothing;
insert into public.conta_crm_comentario (account_id, objeto, objeto_id, autor_id, texto)
select t.account_id, 'tarea', t.id, 'c01a0000-0000-4000-8000-0000000000a1', 'Comentario inventado ' || k
  from public.conta_crm_tarea t cross join generate_series(1, 2) k
 where t.account_id = 'c01a0000-0000-4000-8000-00000000000a' and t.titulo like 'Tarea inventada %';
insert into public.conta_crm_canal_conversacion (account_id, canal, contacto, nombre, estado)
select 'c01a0000-0000-4000-8000-00000000000a', 'correo', 'inventado' || n || '@ejemplo.test', 'Inventado ' || n, 'contestada'
  from generate_series(1, 2000) n;
insert into public.conta_crm_comentario (account_id, objeto, objeto_id, autor_id, texto)
select c.account_id, 'conversacion', c.id, 'c01a0000-0000-4000-8000-0000000000a1', 'Nota ' || k
  from public.conta_crm_canal_conversacion c cross join generate_series(1, 3) k
 where c.account_id = 'c01a0000-0000-4000-8000-00000000000a' and c.contacto like 'inventado%@ejemplo.test';
-- Las cuentas de la tabla de avisos y comentarios crecen mucho: que el planificador lo sepa, como en producción.
analyze public.conta_crm_tarea; analyze public.conta_crm_comentario; analyze public.conta_crm_tarea_persona;
analyze public.conta_crm_tarea_punto; analyze public.conta_crm_lectura; analyze public.conta_crm_canal_conversacion;

create temp table _m (que text, ms numeric) on commit drop;
grant all on _m to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a7', 'role', 'authenticated')::text, true);
do $$
declare
  i int; t0 timestamptz; n int; v_tarea uuid; v_conv uuid[];
begin
  select id into v_tarea from public.conta_crm_tarea where responsable_id = auth.uid() limit 1;
  select array_agg(id) into v_conv from (select id from public.conta_crm_canal_conversacion where contacto like 'inventado%' limit 50) x;
  for i in 1..10 loop
    t0 := clock_timestamp(); select count(*) into n from (select to_jsonb(x) from public.conta_crm_tareas('c01a0000-0000-4000-8000-00000000000a', 'hago') x) y;
    insert into _m values ('hago', extract(epoch from clock_timestamp() - t0) * 1000);
    t0 := clock_timestamp(); select count(*) into n from (select to_jsonb(x) from public.conta_crm_tareas('c01a0000-0000-4000-8000-00000000000a', 'observo') x) y;
    insert into _m values ('observo', extract(epoch from clock_timestamp() - t0) * 1000);
    t0 := clock_timestamp(); select count(*) into n from (select to_jsonb(x) from public.conta_crm_tareas('c01a0000-0000-4000-8000-00000000000a', 'todas') x) y;
    insert into _m values ('todas', extract(epoch from clock_timestamp() - t0) * 1000);
    t0 := clock_timestamp(); select count(*) into n from (select to_jsonb(x) from public.conta_crm_comentarios('tarea', v_tarea) x) y;
    insert into _m values ('chat', extract(epoch from clock_timestamp() - t0) * 1000);
    t0 := clock_timestamp(); select count(*) into n from public.conta_crm_sin_leer('conversacion', v_conv);
    insert into _m values ('sin_leer', extract(epoch from clock_timestamp() - t0) * 1000);
    t0 := clock_timestamp(); select count(*) into n from public.conta_crm_tarea;
    insert into _m values ('rls', extract(epoch from clock_timestamp() - t0) * 1000);
  end loop;
end $$;
reset role;
select que, round(min(ms)) min_ms, round(percentile_cont(0.5) within group (order by ms)::numeric) mediana_ms, round(max(ms)) max_ms
  from _m group by que order by que;
do $$ begin
  if (select max(ms) from _m where que in ('hago', 'observo', 'todas')) > 500
     or (select max(ms) from _m where que in ('chat', 'sin_leer')) > 100
     or (select max(ms) from _m where que = 'rls') > 300 then
    raise exception 'CARGA CRM05: alguna consulta pasa del objetivo (ver la tabla de arriba).';
  end if;
end $$;
select 'CARGA CRM05: todo dentro del objetivo' as resultado;
rollback;
