-- supabase/migrations/20261226T1130_lzr0vh_btar_nada_antiguo.sql
--
-- BTAR · AL PONER UNA TAREA TRAÍDA EN ESPEJO, NADA ANTIGUO SALE HACIA BITRIX24 (Julio, 26/12/2026: «no mandes a Bitrix nada antiguo»).
-- conta_crm_tarea_espejo_adoptar emparejaba lo que había venido de allí, pero un mensaje o un archivo puestos en Sumied entre que
-- la tarea se trajo y que entró en espejo salían en la primera vuelta. Ahora se dan por cerrados: solo sale lo que se escriba después.
-- CAMBIA una función que solo llama el servidor. Ninguna fila cambia al aplicarla. Nada en el camino del pedido. Se puede pasar dos veces.
-- cambia: public.conta_crm_tarea_espejo_adoptar · prueba: supabase/staging/sql/20261226_btar_espejo_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261226T1130_lzr0vh_btar_nada_antiguo.down.sql

select public._respaldar_funcion('public.conta_crm_tarea_espejo_adoptar(uuid,text[])', '20261226T1130_lzr0vh_btar_nada_antiguo');

create or replace function public.conta_crm_tarea_espejo_adoptar(p_tarea uuid, p_gente text[]) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare t public.conta_crm_tarea; v_gente text[]; v_mensajes int; v_archivos int; v_antes int;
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
  -- Lo que ya se había escrito en Sumied es de antes de la copia: no se manda. Queda cerrado, con un número que allí no existe.
  insert into public.conta_crm_tarea_espejo_par (tarea_id, tipo, sumied_id, bitrix_id, base, estado)
  select p_tarea, 'comentario', c.id::text, 'antes:' || c.id, '{}'::jsonb, 'borrado' from public.conta_crm_comentario c
   where c.objeto = 'tarea' and c.objeto_id = p_tarea and c.tipo = 'mensaje' and coalesce(c.datos ->> 'bitrix_id', '') !~ '^c?[0-9]+$'
  union all
  select p_tarea, 'archivo', a.id::text, 'antes:' || a.id, '{}'::jsonb, 'borrado' from public.conta_crm_archivo a
   where a.objeto = 'tarea' and a.objeto_id = p_tarea and a.ruta !~ '/b24-[0-9]+-'
  on conflict do nothing;
  get diagnostics v_antes = row_count;
  return jsonb_build_object('puesta', true, 'mensajes', v_mensajes, 'archivos', v_archivos, 'antiguos', v_antes);
end $$;
revoke all on function public.conta_crm_tarea_espejo_adoptar(uuid, text[]) from public, anon, authenticated;
grant execute on function public.conta_crm_tarea_espejo_adoptar(uuid, text[]) to service_role;
