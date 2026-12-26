-- supabase/migrations/20261226T2000_ab0z0s_tareas_sin_filas_lentas.sql
--
-- TIEMPOS (Julio, 26/12) · «Hoy» salía con «No se han podido leer las tareas». Causa medida en producción (QBO, como Julio, con el rol
-- de la API): conta_crm_tareas pasaba de los 8 s (41 respuestas 500 frente a 27 buenas en la última hora; «canceling statement due to
-- statement timeout»). Como postgres tardaba 15 ms, por eso no se veía: con el rol real, las políticas de las tablas hijas
-- (puntos, tiempos, archivos, comentarios, dependencias) llaman por CADA fila a _conta_crm_tarea_permiso → _conta_crm_alcance, que
-- cuesta unos 23 ms cada vez. Cientos de tareas × cinco tablas = decenas de segundos.
--
-- Arreglo: conta_crm_tareas sigue leyendo las TAREAS con las políticas de siempre (quién ve qué tarea no cambia: sus políticas
-- calculan el alcance una sola vez y son rápidas), pero las cifras de cada tarea ya visible (puntos, bloqueada, archivos, sin leer,
-- minutos) las da UNA función nueva, _conta_crm_tarea_cifras, que lee de una vez para todas. Mismas cifras, mismas columnas.
--
-- añade: public._conta_crm_tarea_cifras(uuid[])
-- cambia: public.conta_crm_tareas · prueba: supabase/staging/sql/20261226_ab0z0s_tareas_sin_filas_lentas_prueba.sql
--   MISMA firma. Respaldo antes, para la vuelta atrás. No cambia ninguna fila. Nada en el camino del pedido.

create or replace function public._conta_crm_tarea_cifras(p_ids uuid[])
returns table (tarea_id uuid, puntos_total int, puntos_hechos int, bloqueada boolean, archivos int, sin_leer int, minutos int)
language plpgsql stable security definer set search_path = public as $$
declare v_yo uuid := auth.uid(); v_cuentas uuid[] := public.current_user_account_ids()::uuid[];  -- una vez: por fila costaba 3,7 ms
begin
  -- Solo cifras (enteros) de las tareas de las cuentas de quien llama, y solo las que ya le dio conta_crm_tareas (que las lee con las
  -- políticas de la tabla). Quien no tiene alcance sobre tareas no recibe nada.
  if v_yo is null or p_ids is null or public._conta_crm_alcance('tareas') = 'nada' then return; end if;
  return query
  select t.id,
         coalesce((select count(*) from public.conta_crm_tarea_punto p where p.tarea_id = t.id), 0)::int,
         coalesce((select count(*) from public.conta_crm_tarea_punto p where p.tarea_id = t.id and p.hecho_at is not null), 0)::int,
         exists (select 1 from public.conta_crm_tarea_dependencia d join public.conta_crm_tarea o on o.id = d.depende_de
                  where d.tarea_id = t.id and o.hecha_at is null and o.archivado_at is null),
         (select count(*)::int from public.conta_crm_archivo a where a.objeto = 'tarea' and a.objeto_id = t.id and a.borrado_at is null),
         (select count(*)::int from public.conta_crm_comentario c
           where c.objeto = 'tarea' and c.objeto_id = t.id and c.tipo = 'mensaje' and c.borrado_at is null and c.autor_id is distinct from v_yo
             and c.creado_at > coalesce((select l.leido_at from public.conta_crm_lectura l where l.user_id = v_yo and l.objeto = 'tarea' and l.objeto_id = t.id), '-infinity')),
         (select coalesce(sum(coalesce(x.minutos, round(extract(epoch from now() - x.inicio_at) / 60)::int)), 0)::int
            from public.conta_crm_tarea_tiempo x where x.tarea_id = t.id)
    from public.conta_crm_tarea t
   where t.id = any (p_ids) and t.account_id = any (v_cuentas);
end $$;
comment on function public._conta_crm_tarea_cifras(uuid[]) is
  'Interna de conta_crm_tareas (26/12): puntos, bloqueada, archivos, sin leer y minutos de varias tareas de una vez, sin las políticas de las tablas hijas (que costaban unos 23 ms por fila). Solo enteros, de las cuentas de quien llama.';
revoke all on function public._conta_crm_tarea_cifras(uuid[]) from public, anon;
grant execute on function public._conta_crm_tarea_cifras(uuid[]) to authenticated;

select public._respaldar_funcion('public.conta_crm_tareas(uuid,text,jsonb,integer)', '20261226T2000_ab0z0s_tareas_sin_filas_lentas');

do $$
declare
  v_def text := pg_get_functiondef('public.conta_crm_tareas(uuid,text,jsonb,integer)'::regprocedure);
  v_ini int := position(E'         coalesce(pu.n, 0), coalesce(pu.h, 0), coalesce(st.n, 0), coalesce(st.h, 0),\n' in v_def);
  v_fin int := position(E'         t.estimado_min\n    from t\n' in v_def);
  v_lat int := position(E'    left join lateral (select count(*)::int n, count(*) filter (where p.hecho_at is not null)::int h\n' in v_def);
  v_sub int := position(E'    left join lateral (select count(*)::int n, count(*) filter (where s.hecha_at is not null)::int h\n' in v_def);
begin
  if v_ini = 0 or v_fin = 0 or v_lat = 0 or v_sub = 0 or v_fin < v_ini or v_lat < v_fin or v_sub < v_lat then
    raise exception 'TIEMPOS: el cuerpo vigente de conta_crm_tareas no es el esperado. No se toca nada.';
  end if;
  v_def := substr(v_def, 1, v_ini - 1)
    || E'         coalesce(ci.puntos_total, 0), coalesce(ci.puntos_hechos, 0), coalesce(st.n, 0), coalesce(st.h, 0),\n'
    || E'         coalesce(ci.bloqueada, false), coalesce(ci.archivos, 0), coalesce(ci.sin_leer, 0), coalesce(ci.minutos, 0),\n'
    || substr(v_def, v_fin, v_lat - v_fin)
    || E'    left join public._conta_crm_tarea_cifras((select array_agg(x.id) from t x)) ci on ci.tarea_id = t.id\n'
    || substr(v_def, v_sub);
  execute v_def;
end $$;
