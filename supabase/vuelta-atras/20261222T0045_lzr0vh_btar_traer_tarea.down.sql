-- supabase/vuelta-atras/20261222T0045_lzr0vh_btar_traer_tarea.down.sql
-- La vuelta atrás de la BTAR 0045: las dos funciones como estaban, y fuera lo nuevo. Las tareas ya traídas se quedan (son de
-- Sumied); solo pierden el número que tenían en Bitrix24.
drop function if exists public.conta_crm_tarea_traer(uuid, jsonb);
drop function if exists public.conta_crm_tarea_traida_quitar(uuid, text);
CREATE OR REPLACE FUNCTION public._conta_crm_avisar(p_cuenta uuid, p_user uuid, p_texto text, p_objeto text, p_objeto_id uuid, p_registro uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_sup uuid;
begin
  if p_user is null or p_user is not distinct from auth.uid() then return; end if;
  insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
  values (p_cuenta, p_user, p_registro, left(p_texto, 1000), p_objeto, p_objeto_id);
  -- CRM19 · Si está ausente y tiene suplente, el suplente también se entera (si falla, el aviso de la persona queda).
  begin
    v_sup := public._conta_crm_suplente_de(p_cuenta, p_user);
    if v_sup is not null and v_sup is distinct from auth.uid() then
      insert into public.conta_crm_aviso (account_id, user_id, registro_id, texto, objeto, objeto_id)
      values (p_cuenta, v_sup, p_registro, left('Cubres a ' || public._conta_crm_canal_firma_de(p_cuenta, p_user) || ': ' || p_texto, 1000), p_objeto, p_objeto_id);
    end if;
  exception when others then null;
  end;
end $function$;

CREATE OR REPLACE FUNCTION public._conta_crm_comentario_antes()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_yo uuid := auth.uid(); v_cuenta uuid; k text;
begin
  if tg_op = 'INSERT' then
    v_cuenta := public._conta_crm_cuenta_de(new.objeto, new.objeto_id);
    if v_cuenta is null or v_cuenta <> new.account_id then raise exception 'CRM: eso no es de esta cuenta.' using errcode = '23503'; end if;
    if new.respuesta_a is not null and not exists (select 1 from public.conta_crm_comentario c where c.id = new.respuesta_a
                                                      and c.objeto = new.objeto and c.objeto_id = new.objeto_id) then
      raise exception 'CRM: esa respuesta no es de este hilo.' using errcode = '23503';
    end if;
    new.menciones := coalesce((select array_agg(distinct m) from unnest(new.menciones) m where m is not null), '{}');
    new.editado_at := null; new.borrado_at := null; new.reacciones := '{}';
    new.creado_at := now();
    return new;
  end if;
  -- UPDATE: lo fijo no se mueve.
  new.id := old.id; new.account_id := old.account_id; new.objeto := old.objeto; new.objeto_id := old.objeto_id;
  new.tipo := old.tipo; new.autor_id := old.autor_id; new.creado_at := old.creado_at; new.respuesta_a := old.respuesta_a;
  if v_yo is not null and v_yo is distinct from old.autor_id then
    -- De otro: solo cambia mi nombre dentro de las reacciones.
    if new.texto is distinct from old.texto or new.borrado_at is distinct from old.borrado_at or new.menciones is distinct from old.menciones
       or new.menciona_equipos is distinct from old.menciona_equipos or new.datos is distinct from old.datos then
      raise exception 'CRM: solo quien lo escribió puede cambiar un comentario.' using errcode = '42501';
    end if;
    for k in select distinct key from (select jsonb_object_keys(old.reacciones) key union select jsonb_object_keys(new.reacciones)) x loop
      if (select coalesce(array_agg(e) filter (where e <> v_yo::text), '{}') from jsonb_array_elements_text(coalesce(old.reacciones -> k, '[]')) e)
         is distinct from
         (select coalesce(array_agg(e) filter (where e <> v_yo::text), '{}') from jsonb_array_elements_text(coalesce(new.reacciones -> k, '[]')) e) then
        raise exception 'CRM: solo puedes cambiar tu reacción.' using errcode = '42501';
      end if;
    end loop;
  end if;
  if new.borrado_at is not null and old.borrado_at is null then new.texto := '(borrado)'; new.menciones := '{}'; end if;
  if new.texto is distinct from old.texto and new.borrado_at is null then new.editado_at := now(); end if;
  return new;
end $function$;

drop index if exists public.conta_crm_tarea_externo_uk;
alter table public.conta_crm_tarea drop column if exists externo_url;
alter table public.conta_crm_tarea drop column if exists externo_id;
alter table public.conta_crm_tarea drop column if exists externo_crm;
