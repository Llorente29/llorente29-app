-- cambia: public._conta_crm_veo · prueba: supabase/staging/sql/20261214_crm20_chat_prueba.sql
-- cambia: public._conta_crm_cuenta_de · prueba: supabase/staging/sql/20261214_crm20_chat_prueba.sql
-- cambia: public._conta_crm_comentario_despues · prueba: supabase/staging/sql/20261214_crm20_chat_prueba.sql
-- cambia: public.conta_crm_comentario · prueba: supabase/staging/sql/20261214_crm20_chat_prueba.sql
-- cambia: public.conta_crm_lectura · prueba: supabase/staging/sql/20261214_crm20_chat_prueba.sql
-- cambia: public.conta_crm_archivo · prueba: supabase/staging/sql/20261214_crm20_chat_prueba.sql
-- cambia: public.conta_crm_aviso · prueba: supabase/staging/sql/20261214_crm20_chat_prueba.sql
--
-- supabase/migrations/20261214T1416_crm20_chat_comun.sql
--
-- CRM20 · Módulo 2 del mapa del CRM (Organización), PR 6: Chat interno, la parte que CAMBIA EN CALIENTE. La 1415 (que
-- solo añade) va antes y lo explica entero. Aquí el chat común de tareas, bandeja y fichas (CRM05) aprende a colgar
-- también de un chat, sin duplicar nada:
--   · Las comprobaciones de «objeto» de conta_crm_comentario, conta_crm_lectura, conta_crm_archivo y conta_crm_aviso
--     admiten 'chat'. Solo amplían, pero quitar la comprobación vieja cuenta como destruir → el real puede pedir
--     «autorizo» = 20261214T1416_crm20_chat_comun.sql (lo dice el analizador). En producción, el 14/12: 60 comentarios,
--     todos de tarea, conversación o ficha → ninguno deja de cumplir.
--   · Tres funciones que existen, con la misma firma, guardadas antes con _respaldar_funcion: _conta_crm_veo (un chat
--     lo ven solo sus miembros), _conta_crm_cuenta_de (la cuenta de un chat) y _conta_crm_comentario_despues (en un
--     chat: sube en la lista, avisa a los mencionados y, en un directo, a la otra persona; lo demás, igual que antes).
-- No cambia ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1416_crm20_chat_comun.down.sql.

select public._respaldar_funcion('public._conta_crm_veo(text,uuid)', '20261214T1416_crm20_chat_comun');
select public._respaldar_funcion('public._conta_crm_cuenta_de(text,uuid)', '20261214T1416_crm20_chat_comun');
select public._respaldar_funcion('public._conta_crm_comentario_despues()', '20261214T1416_crm20_chat_comun');

-- ── 1 · El objeto admite «chat» ──────────────────────────────────────────────────────────────────────────────────
alter table public.conta_crm_comentario drop constraint if exists conta_crm_comentario_objeto_check;
alter table public.conta_crm_comentario add constraint conta_crm_comentario_objeto_check check (objeto in ('tarea', 'conversacion', 'registro', 'chat'));
alter table public.conta_crm_lectura drop constraint if exists conta_crm_lectura_objeto_check;
alter table public.conta_crm_lectura add constraint conta_crm_lectura_objeto_check check (objeto in ('tarea', 'conversacion', 'registro', 'chat'));
alter table public.conta_crm_archivo drop constraint if exists conta_crm_archivo_objeto_check;
alter table public.conta_crm_archivo add constraint conta_crm_archivo_objeto_check check (objeto in ('tarea', 'conversacion', 'registro', 'chat'));
alter table public.conta_crm_aviso drop constraint if exists conta_crm_aviso_objeto_check;
alter table public.conta_crm_aviso add constraint conta_crm_aviso_objeto_check check (objeto is null or objeto in ('tarea', 'conversacion', 'registro', 'chat'));

-- ── 2 · ¿Veo esto? Un chat, solo sus miembros (lo demás, como en la 1151) ────────────────────────────────────────
create or replace function public._conta_crm_veo(p_objeto text, p_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  if p_objeto = 'tarea' then return public._conta_crm_tarea_permiso(p_id, false); end if;
  if p_objeto = 'conversacion' then return public._conta_crm_conv_veo(p_id); end if;
  if p_objeto = 'registro' then
    select account_id, responsable_id, equipo into r from public.conta_crm_registro where id = p_id;
    return r.account_id is not null and public._conta_crm_puede(r.account_id, r.responsable_id, r.equipo, false);
  end if;
  if p_objeto = 'chat' then return public._conta_crm_chat_veo(p_id); end if;
  return false;
end $$;

-- ── 3 · La cuenta de un chat ─────────────────────────────────────────────────────────────────────────────────────
create or replace function public._conta_crm_cuenta_de(p_objeto text, p_id uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select case p_objeto
    when 'tarea' then (select account_id from public.conta_crm_tarea where id = p_id)
    when 'conversacion' then (select account_id from public.conta_crm_canal_conversacion where id = p_id)
    when 'registro' then (select account_id from public.conta_crm_registro where id = p_id)
    when 'chat' then (select account_id from public.conta_crm_chat where id = p_id)
  end
$$;

-- ── 4 · Después de un comentario ─────────────────────────────────────────────────────────────────────────────────
-- Después de un comentario (CRM20: y en un chat): avisos (menciones y quien está en la cosa), mencionado en una tarea = observador, y lo
-- mío queda leído.
create or replace function public._conta_crm_comentario_despues() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_yo uuid := new.autor_id; v_quien text; v_titulo text; v_registro uuid; v_mencion uuid[]; u uuid; v_otros uuid[];
begin
  if new.objeto = 'chat' then
    -- CRM20 · Un chat: sube arriba en la lista de todos; avisa a quien mencionan (aunque lo tenga silenciado) y, en un
    -- directo, a la otra persona si no lo tiene silenciado. En grupos y departamentos, el resto lo dice la cifra.
    update public.conta_crm_chat set ultimo_at = greatest(ultimo_at, new.creado_at) where id = new.objeto_id;
    if new.tipo <> 'mensaje' then return null; end if;
    v_quien := public._conta_crm_persona_nombre(new.account_id, v_yo);
    select case when c.tipo = 'directo' then 'vuestro chat' else public._conta_crm_chat_nombre(c.id) end into v_titulo
      from public.conta_crm_chat c where c.id = new.objeto_id;
    select coalesce(array_agg(distinct x), '{}') into v_mencion from (
        select unnest(new.menciones) x
        union select r.user_id from public.conta_crm_rol r where r.account_id = new.account_id and r.equipo = any (new.menciona_equipos)) s
      where x is distinct from v_yo and x in (select public._conta_crm_chat_gente(new.objeto_id));
    foreach u in array v_mencion loop
      perform public._conta_crm_avisar(new.account_id, u, v_quien || ' te ha mencionado en «' || coalesce(v_titulo, 'el chat') || '»: ' || left(new.texto, 200),
                                       'chat', new.objeto_id, null);
    end loop;
    for u in select m.user_id from public.conta_crm_chat c join public.conta_crm_chat_miembro m on m.chat_id = c.id
              where c.id = new.objeto_id and c.tipo = 'directo' and m.user_id is distinct from v_yo and not (m.user_id = any (v_mencion))
                and not exists (select 1 from public.conta_crm_chat_pref p where p.chat_id = c.id and p.user_id = m.user_id and p.silenciado) loop
      perform public._conta_crm_avisar(new.account_id, u, v_quien || ': ' || left(new.texto, 200), 'chat', new.objeto_id, null);
    end loop;
    if v_yo is not null then
      insert into public.conta_crm_lectura (user_id, objeto, objeto_id, account_id, leido_at)
      values (v_yo, new.objeto, new.objeto_id, new.account_id, new.creado_at)
      on conflict (user_id, objeto, objeto_id) do update set leido_at = greatest(public.conta_crm_lectura.leido_at, excluded.leido_at);
    end if;
    return null;
  end if;
  if new.tipo <> 'mensaje' then return null; end if;
  v_quien := public._conta_crm_persona_nombre(new.account_id, v_yo);
  -- Las menciones de equipo son sus personas.
  v_mencion := coalesce((select array_agg(distinct x) from (
      select unnest(new.menciones) x
      union select r.user_id from public.conta_crm_rol r where r.account_id = new.account_id and r.equipo = any (new.menciona_equipos)) s
    where x is distinct from v_yo), '{}');
  if new.objeto = 'tarea' then
    select t.titulo, t.registro_id into v_titulo, v_registro from public.conta_crm_tarea t where t.id = new.objeto_id;
    foreach u in array v_mencion loop
      insert into public.conta_crm_tarea_persona (tarea_id, user_id, account_id, papel, puesto_por)
      select new.objeto_id, u, new.account_id, 'observador', v_yo
       where not exists (select 1 from public.conta_crm_tarea t where t.id = new.objeto_id and (t.responsable_id = u or t.creada_por = u))
      on conflict (tarea_id, user_id) do nothing;
    end loop;
    select coalesce(array_agg(distinct x), '{}') into v_otros from (
      select t.responsable_id x from public.conta_crm_tarea t where t.id = new.objeto_id
      union select t.creada_por from public.conta_crm_tarea t where t.id = new.objeto_id
      union select p.user_id from public.conta_crm_tarea_persona p where p.tarea_id = new.objeto_id) s
     where x is not null and x is distinct from v_yo and not (x = any (v_mencion));
  elsif new.objeto = 'conversacion' then
    select coalesce(nullif(btrim(c.nombre), ''), c.contacto), c.registro_id into v_titulo, v_registro
      from public.conta_crm_canal_conversacion c where c.id = new.objeto_id;
    select coalesce(array_agg(c.responsable), '{}') into v_otros from public.conta_crm_canal_conversacion c
     where c.id = new.objeto_id and c.responsable is not null and c.responsable is distinct from v_yo and not (c.responsable = any (v_mencion));
  else
    select r.titulo, r.id into v_titulo, v_registro from public.conta_crm_registro r where r.id = new.objeto_id;
    select coalesce(array_agg(r.responsable_id), '{}') into v_otros from public.conta_crm_registro r
     where r.id = new.objeto_id and r.responsable_id is not null and r.responsable_id is distinct from v_yo and not (r.responsable_id = any (v_mencion));
  end if;
  foreach u in array v_mencion loop
    perform public._conta_crm_avisar(new.account_id, u, v_quien || ' te ha mencionado en «' || coalesce(v_titulo, '…') || '»: ' || left(new.texto, 200),
                                     new.objeto, new.objeto_id, v_registro);
  end loop;
  foreach u in array v_otros loop
    perform public._conta_crm_avisar(new.account_id, u, v_quien || ' comentó en «' || coalesce(v_titulo, '…') || '»: ' || left(new.texto, 200),
                                     new.objeto, new.objeto_id, v_registro);
  end loop;
  if v_yo is not null then
    insert into public.conta_crm_lectura (user_id, objeto, objeto_id, account_id, leido_at)
    values (v_yo, new.objeto, new.objeto_id, new.account_id, new.creado_at)
    on conflict (user_id, objeto, objeto_id) do update set leido_at = greatest(public.conta_crm_lectura.leido_at, excluded.leido_at);
  end if;
  return null;
end $$;
