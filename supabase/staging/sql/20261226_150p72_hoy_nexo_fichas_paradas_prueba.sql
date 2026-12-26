-- supabase/staging/sql/20261226_150p72_hoy_nexo_fichas_paradas_prueba.sql
--
-- SOLO STAGING (y la base local). Prueba de la 20261226T1400_150p72_hoy_nexo_fichas_paradas. Todo en una transacción con ROLLBACK.
-- La función de antes (0645) se monta en pg_temp y se le pregunta lo mismo que a la nueva, con las mismas fichas
-- inventadas (T11): tienen que contestar igual. Y con 4.000 en la copia, la nueva no puede tardar más de 3 segundos.
begin;
do $$ begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA HOY NEXO: esta base tiene cuentas de producción. No se toca nada.';
  end if;
end $$;

create or replace function pg_temp.fichas_de_antes(p_cuenta uuid, p_quien text default 'yo', p_desde integer default 0,
                                                        p_limite integer default 50)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with abiertas as (
    select r.id, r.titulo, r.importe, r.responsable_id, r.externo_crm, r.externo_url, r.objeto_id, r.embudo_id, r.paso_id,
           r.paso_desde, p.nombre as paso, p.dias_max, r.externo_id
      from public.conta_crm_registro r
      join public.conta_crm_paso p on p.id = r.paso_id
     where r.account_id = p_cuenta and r.archivado_at is null and r.externo_borrado_at is null and p.cierre is null
       and (p_quien = 'todos' or r.responsable_id = (select auth.uid()))
  ),
  con_reloj as (
    select a.*, c.n ->> 'responsable' as bx_responsable,
           coalesce(nullif(coalesce(c.datos ->> 'MOVED_TIME', c.datos ->> 'movedTime'), '')::timestamptz, a.paso_desde) as parada_desde
      from abiertas a
      left join public.conta_crm_bitrix_crudo c
        on a.externo_crm = 'bitrix24' and c.account_id = p_cuenta and c.tipo || ':' || c.bitrix_id = a.externo_id
  ),
  paradas as (
    select x.* from con_reloj x
     where x.parada_desde < now() - make_interval(days => coalesce(x.dias_max, 7))
       and not exists (select 1 from public.conta_crm_tarea t
                        where t.registro_id = x.id and t.archivado_at is null
                          and public._conta_crm_tarea_estado(t.estado, t.hecha_at, t.archivado_at) not in ('hecha', 'cancelada'))
  )
  select jsonb_build_object(
    'abiertas', (select count(*) from abiertas),
    'importe', coalesce((select sum(importe) from abiertas), 0),
    'parados', (select count(*) from paradas),
    'filas', coalesce((
      select jsonb_agg(f order by f.parada_desde desc, f.id) from (
        select y.id, y.titulo, y.importe, y.responsable_id, y.externo_crm, y.externo_url, y.paso, y.parada_desde,
               y.bx_responsable as responsable_bitrix, o.nombre as objeto, e.nombre as embudo
          from paradas y
          left join public.conta_crm_objeto o on o.id = y.objeto_id
          left join public.conta_crm_embudo e on e.id = y.embudo_id
         order by y.parada_desde desc, y.id
         offset greatest(p_desde, 0) limit least(greatest(p_limite, 1), 200)
      ) f), '[]'::jsonb)
  )
$$;
grant execute on function pg_temp.fichas_de_antes(uuid, text, integer, integer) to authenticated;
create temp table _p (clave text primary key, id uuid) on commit drop;
grant all on _p to authenticated;

set local session_replication_role = replica;
insert into public.conta_crm_rol (account_id, user_id, rol) values ('c01a0000-0000-4000-8000-00000000000a', 'c01a0000-0000-4000-8000-0000000000a1', 'administrador')
on conflict (account_id, user_id) do update set rol = 'administrador';
insert into _p select f, gen_random_uuid() from unnest(array['objeto', 'embudo', 'uno', 'gana']) f;
insert into public.conta_crm_objeto (id, account_id, clave, nombre, nombre_plural)
select id, 'c01a0000-0000-4000-8000-00000000000a', 'hoy_prueba_objeto', 'Prueba', 'Pruebas' from _p where clave = 'objeto';
insert into public.conta_crm_embudo (id, account_id, objeto_id, clave, nombre)
select id, 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'), 'hoy_prueba_embudo', 'Prueba' from _p where clave = 'embudo';
insert into public.conta_crm_paso (id, account_id, embudo_id, clave, nombre, cierre)
select id, 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'embudo'), clave, clave, case when clave = 'gana' then 'ganado' end
  from _p where clave in ('uno', 'gana');
-- 2.000 de la copia (una de cada diez, abierta; la 990010, sin su crudo), 3 de aquí y tareas abiertas en unas pocas.
insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, titulo, importe, responsable_id, origen, externo_crm, externo_id, paso_desde)
select gen_random_uuid(), 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'), (select id from _p where clave = 'embudo'),
       (select id from _p where clave = case when g % 10 = 0 then 'uno' else 'gana' end), 'Inventado ' || g, g,
       case when g % 20 = 0 then 'c01a0000-0000-4000-8000-0000000000a1'::uuid end, 'pantalla', 'bitrix24', 'deal:' || (990000 + g), now() - interval '9 days'
  from generate_series(1, 2000) g;
insert into public.conta_crm_registro (id, account_id, objeto_id, embudo_id, paso_id, titulo, importe, responsable_id, origen, paso_desde)
select gen_random_uuid(), 'c01a0000-0000-4000-8000-00000000000a', (select id from _p where clave = 'objeto'), (select id from _p where clave = 'embudo'),
       (select id from _p where clave = 'uno'), 'Inventado de aquí ' || g, g, 'c01a0000-0000-4000-8000-0000000000a1', 'pantalla', now() - g * interval '6 days'
  from generate_series(1, 3) g;
insert into public.conta_crm_bitrix_crudo (account_id, tipo, bitrix_id, n, datos, huella)
select 'c01a0000-0000-4000-8000-00000000000a', t, (990000 + g)::text, jsonb_build_object('responsable', '90' || g),
       case when g % 3 = 0 then '{}'::jsonb else jsonb_build_object(case when g % 2 = 0 then 'MOVED_TIME' else 'movedTime' end,
         to_char((now() - (g % 40) * interval '1 day') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"')) end, 'prueba-hoy'
  from generate_series(1, 2000) g, unnest(array['deal', 'contact']) t where g <> 10;
insert into public.conta_crm_tarea (id, account_id, registro_id, titulo, estado)
select gen_random_uuid(), 'c01a0000-0000-4000-8000-00000000000a', id, 'Inventada', case when importe % 200 = 0 then 'hecha' else 'pendiente' end
  from public.conta_crm_registro where account_id = 'c01a0000-0000-4000-8000-00000000000a' and titulo ~ '^Inventado [0-9]*00$';
set local session_replication_role = origin;
analyze public.conta_crm_registro; analyze public.conta_crm_bitrix_crudo;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'c01a0000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
do $$
declare v_quien text; v_desde int; v_antes jsonb; v_ahora jsonb; v_t timestamptz;
begin
  foreach v_quien in array array['todos', 'yo'] loop
    foreach v_desde in array array[0, 50] loop
      v_antes := pg_temp.fichas_de_antes('c01a0000-0000-4000-8000-00000000000a', v_quien, v_desde, 50);
      v_t := clock_timestamp();
      v_ahora := public.conta_crm_hoy_fichas('c01a0000-0000-4000-8000-00000000000a', v_quien, v_desde, 50);
      if clock_timestamp() - v_t > interval '3 seconds' then raise exception 'HOY NEXO: % tarda %', v_quien, clock_timestamp() - v_t; end if;
      if v_antes is distinct from v_ahora then raise exception 'HOY NEXO: % desde % no contesta lo mismo que antes', v_quien, v_desde; end if;
      if v_desde = 0 and ((v_ahora ->> 'parados')::int = 0 or (v_ahora ->> 'parados')::int >= (v_ahora ->> 'abiertas')::int) then
        raise exception 'HOY NEXO: la prueba no distingue paradas de abiertas (%)', v_ahora - 'filas';
      end if;
    end loop;
  end loop;
  raise notice 'HOY NEXO: todo bien';
end $$;
reset role;
rollback;
