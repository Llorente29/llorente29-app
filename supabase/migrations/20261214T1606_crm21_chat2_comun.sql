-- cambia: public._conta_crm_comentario_despues · prueba: supabase/staging/sql/20261214_crm21_chat2_prueba.sql
--
-- supabase/migrations/20261214T1606_crm21_chat2_comun.sql
--
-- CRM21 · Chat interno, fase 2: la parte que CAMBIA EN CALIENTE. La 1605 (que solo añade) va antes y lo explica.
--   · _conta_crm_comentario_despues (misma firma, guardada antes con _respaldar_funcion): en un chat, una respuesta
--     en hilo (respuesta_a + datos.en_hilo) avisa a quien escribió el mensaje y a quien ya respondió en el hilo. Lo
--     demás, byte a byte como lo dejó la 1416.
--   · pg_cron «conta-crm-chat», cada minuto: conta_crm_chat_minuto (salen los mensajes programados y llegan los
--     recordatorios de lo guardado).
-- No cambia ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1606_crm21_chat2_comun.down.sql.

select public._respaldar_funcion('public._conta_crm_comentario_despues()', '20261214T1606_crm21_chat2_comun');

-- ── 1 · Después de un comentario ─────────────────────────────────────────────────────────────────────────────────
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
    -- CRM21 · Una respuesta en hilo avisa a quien escribió el mensaje y a quien ya respondió en ese hilo (aunque tenga
    -- el chat silenciado: el hilo lo sigue), salvo a quien ya avisó la mención y a quien ya no está en el chat.
    v_otros := '{}';
    if new.respuesta_a is not null and coalesce((new.datos ->> 'en_hilo')::boolean, false) then
      select coalesce(array_agg(distinct x), '{}') into v_otros from (
          select r.autor_id x from public.conta_crm_comentario r where r.id = new.respuesta_a
          union select h.autor_id from public.conta_crm_comentario h
                 where h.respuesta_a = new.respuesta_a and h.id <> new.id and h.borrado_at is null
                   and coalesce((h.datos ->> 'en_hilo')::boolean, false)) s
        where x is not null and x is distinct from v_yo and not (x = any (v_mencion)) and x in (select public._conta_crm_chat_gente(new.objeto_id));
      foreach u in array v_otros loop
        perform public._conta_crm_avisar(new.account_id, u, v_quien || ' respondió en un hilo de «' || coalesce(v_titulo, 'el chat') || '»: ' || left(new.texto, 200),
                                         'chat', new.objeto_id, null);
      end loop;
    end if;
    for u in select m.user_id from public.conta_crm_chat c join public.conta_crm_chat_miembro m on m.chat_id = c.id
              where c.id = new.objeto_id and c.tipo = 'directo' and m.user_id is distinct from v_yo and not (m.user_id = any (v_mencion))
                and not (m.user_id = any (v_otros))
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

-- ── 2 · El reloj de cada minuto ──────────────────────────────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-chat') then perform cron.unschedule('conta-crm-chat'); end if;
    perform cron.schedule('conta-crm-chat', '* * * * *', $cron$select public.conta_crm_chat_minuto()$cron$);
  end if;
end $$;
