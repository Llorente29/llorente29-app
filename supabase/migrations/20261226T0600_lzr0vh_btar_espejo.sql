-- supabase/migrations/20261226T0600_lzr0vh_btar_espejo.sql
--
-- BTAR · LAS TAREAS TRAÍDAS DE BITRIX24, EN ESPEJO (Julio, 26/12/2026: «lo que quiero es una copia espejo, como lo que ya hemos
-- hecho con 2 o 3 tareas»). La copia en los dos sentidos (ESPJ) solo valía para tareas nacidas en Sumied. Aquí:
--   · conta_crm_tarea_espejo_adoptar: pone la copia a una tarea que ya se trajo. Empareja lo que ya está en los dos sitios
--     (mensajes y archivos), para que nada se repita: lo antiguo NO se manda a Bitrix24. Lo demás (campos y pasos) lo
--     empareja la función conta-crm-tarea-espejo en su primera vuelta, que es quien ve los dos lados;
--   · conta_crm_tarea_espejo_tomar: con cientos de tareas en copia, primero las que han cambiado (en Sumied, o en Bitrix24
--     según pedida_at) y luego, por turno, las demás. Con pocas, igual que hoy: todas cada minuto.
-- AÑADE una columna y una función; cambia el orden de una. Ninguna fila cambia y ninguna tarea queda en espejo al aplicarla:
-- eso lo hace, tarea a tarea, el workflow «Traer una tarea de Bitrix24». Nada en el camino del pedido. Se puede pasar dos veces.
-- cambia: public.conta_crm_tarea_espejo_tomar · prueba: supabase/staging/sql/20261226_btar_espejo_prueba.sql
-- cambia: public.conta_crm_tarea_espejo · prueba: supabase/staging/sql/20261226_btar_espejo_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T0600_lzr0vh_btar_espejo.down.sql

select public._respaldar_funcion('public.conta_crm_tarea_espejo_tomar(integer)', '20261226T0600_lzr0vh_btar_espejo');

alter table public.conta_crm_tarea_espejo add column if not exists pedida_at timestamptz;
comment on column public.conta_crm_tarea_espejo.pedida_at is 'BTAR · Cuándo se vio en Bitrix24 el último cambio. Si es posterior a la última copia, la tarea pasa delante.';

create or replace function public.conta_crm_tarea_espejo_adoptar(p_tarea uuid, p_gente text[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare t public.conta_crm_tarea; v_gente text[]; v_mensajes int; v_archivos int;
begin
  select * into t from public.conta_crm_tarea where id = p_tarea for update;
  if t.id is null then raise exception 'Esa tarea no existe.' using errcode = 'P0002'; end if;
  if t.externo_crm is distinct from 'bitrix24' or coalesce(t.externo_id, '') !~ '^[0-9]+$' then raise exception 'Esa tarea no se trajo de Bitrix24.' using errcode = '22023'; end if;
  if t.archivado_at is not null then return jsonb_build_object('puesta', false, 'porque', 'archivada'); end if;
  if exists (select 1 from public.conta_crm_tarea_espejo e where e.tarea_id = p_tarea or (e.account_id = t.account_id and e.bitrix_id = t.externo_id)) then
    return jsonb_build_object('puesta', false, 'porque', 'ya la tenía');
  end if;
  -- La gente, sin repetir y en su orden; la tabla admite 20.
  select array_agg(g order by o) into v_gente from (
    select g, min(o) o from unnest(p_gente) with ordinality x(g, o) where g ~ '^[1-9][0-9]*$' group by g order by min(o) limit 20) y;
  if v_gente is null then raise exception 'Hay que decir quién participa.' using errcode = '22023'; end if;
  insert into public.conta_crm_tarea_espejo (tarea_id, account_id, gente, bitrix_id) values (p_tarea, t.account_id, v_gente, t.externo_id);

  -- Un mensaje del chat queda con su pareja. Uno de los comentarios antiguos («c123») no está en el chat: se da por cerrado,
  -- para que ni se mande ni se busque allí. Uno borrado en Sumied no se borra allí por poner la copia.
  insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id, base, estado)
  select p_tarea, 'comentario', c.id::text, c.datos ->> 'bitrix_id', jsonb_build_object('s', c.texto, 'b', c.texto),
         case when c.borrado_at is null and c.datos ->> 'bitrix_id' ~ '^[0-9]+$' then 'copiado' else 'borrado' end
    from public.conta_crm_comentario c
   where c.objeto = 'tarea' and c.objeto_id = p_tarea and c.tipo = 'mensaje' and c.datos ->> 'bitrix_id' ~ '^c?[0-9]+$'
  on conflict do nothing;
  get diagnostics v_mensajes = row_count;
  -- El número del archivo en Bitrix24 va en su ruta (rutaDe, traerTarea.ts).
  insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id, base, estado)
  select p_tarea, 'archivo', a.id::text, substring(a.ruta from '/b24-([0-9]+)-'), '{}'::jsonb, case when a.borrado_at is null then 'copiado' else 'borrado' end
    from public.conta_crm_archivo a
   where a.objeto = 'tarea' and a.objeto_id = p_tarea and a.ruta ~ '/b24-[0-9]+-'
  on conflict do nothing;
  get diagnostics v_archivos = row_count;
  return jsonb_build_object('puesta', true, 'mensajes', v_mensajes, 'archivos', v_archivos);
end $$;
revoke all on function public.conta_crm_tarea_espejo_adoptar(uuid, text[]) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_adoptar(uuid, text[]) to service_role;

create or replace function public.conta_crm_tarea_espejo_tomar(p_limite integer default 5) returns table (tarea_id uuid, account_id uuid, portal text)
language plpgsql volatile security definer set search_path = public as $$
begin
  return query
  with x as (
    select e.tarea_id from public.conta_crm_tarea_espejo e join public.conta_crm_tarea t on t.id = e.tarea_id
     where public._conta_crm_tarea_espejo_toca(e)
     order by coalesce(e.ultimo_ok_at is null or e.pedida_at > e.ultimo_ok_at or t.cambiado_at > e.ultimo_ok_at
               or exists (select 1 from public.conta_crm_comentario c where c.objeto = 'tarea' and c.objeto_id = e.tarea_id
                            and greatest(c.creado_at, c.editado_at, c.borrado_at) > e.ultimo_ok_at)
               or exists (select 1 from public.conta_crm_archivo a where a.objeto = 'tarea' and a.objeto_id = e.tarea_id
                            and greatest(a.creado_at, a.borrado_at) > e.ultimo_ok_at), false) desc,
              e.ultimo_ok_at nulls last
     limit greatest(1, least(p_limite, 20)) for update of e skip locked)
  update public.conta_crm_tarea_espejo e set tomada_hasta = now() + interval '3 minutes' from x, public.conta_crm c
   where e.tarea_id = x.tarea_id and c.account_id = e.account_id and c.crm = 'bitrix24'
  returning e.tarea_id, e.account_id, c.portal;
end $$;
revoke all on function public.conta_crm_tarea_espejo_tomar(integer) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_tomar(integer) to service_role;
