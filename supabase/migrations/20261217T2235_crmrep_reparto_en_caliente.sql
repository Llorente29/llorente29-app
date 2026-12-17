-- cambia: public.conta_crm_canal_avisar · prueba: supabase/staging/sql/20261217_crmrep_reparto_responsables_prueba.sql
-- cambia: public.conta_crm_bitrix_usuarios · prueba: supabase/staging/sql/20261217_crmrep_reparto_responsables_prueba.sql
-- cambia: public.conta_crm_tarea · prueba: supabase/staging/sql/20261217_crmrep_reparto_responsables_prueba.sql
--
-- supabase/migrations/20261217T2235_crmrep_reparto_en_caliente.sql
--
-- CRMREP · PR A · Lo que CAMBIA EN CALIENTE del reparto de responsables. Va justo después de la 2230 (que solo añade las
-- funciones que se usan aquí). Separada para que staging reciba de verdad la 2230 desde la rama y esta solo en ROLLBACK.
-- CAMBIA EN CALIENTE (misma firma, respaldadas antes; la vuelta atrás las restaura):
--   · conta_crm_canal_avisar: la «Contestar a…» no se crea si la conversación ya tiene una automática abierta (se marca
--     avisada); y su responsable, la persona de la conversación en la Bandeja y, si no hay, el respaldo.
--   · conta_crm_bitrix_usuarios: el usuario de Sumied de un usuario de Bitrix24 mira primero la unión a mano de Equipo
--     (conta_crm_persona.bitrix_id), luego el correo. Antes, cada pasada de la copia la pisaba con solo el correo.
--   · conta_crm_tarea: dos disparadores nuevos, solo para las automáticas (origen = 'automatica'): antes de crearla,
--     el último paso del respaldo (la persona de la conversación) y el aviso de plazo pasado; después, una tarea por hilo.
-- Nada en el camino del pedido. No cambia datos al aplicarse.
-- Vuelta atrás: supabase/vuelta-atras/20261217T2235_crmrep_reparto_en_caliente.down.sql


-- ── 1 · Los disparadores de las automáticas ─────────────────────────────────────────────────────────────────────────
create trigger conta_crm_tarea_a_reparto before insert on public.conta_crm_tarea
  for each row execute function public._conta_crm_tarea_auto_antes();
create trigger conta_crm_tarea_d_una_por_hilo after insert on public.conta_crm_tarea
  for each row execute function public._conta_crm_tarea_auto_despues();


-- ── 2 · «Contestar a…»: no si ya hay automática; con el respaldo (CAMBIO EN CALIENTE, misma firma) ─────────────────
select public._respaldar_funcion('public.conta_crm_canal_avisar(interval)', '20261217T2235_crmrep_reparto_en_caliente');
create or replace function public.conta_crm_canal_avisar(p_plazo interval default interval '2 hours')
returns int language plpgsql security definer set search_path = public as $$
declare c record; v_tarea uuid; v_resp uuid; n int := 0;
begin
  update public.conta_crm_tarea t set hecha_at = now()
    from public.conta_crm_canal_conversacion cv
   where cv.aviso_tarea_id = t.id and cv.estado <> 'sin_contestar' and t.hecha_at is null;
  update public.conta_crm_canal_conversacion set aviso_tarea_id = null where aviso_tarea_id is not null and estado <> 'sin_contestar';
  for c in
    select cv.id, cv.account_id, cv.canal, cv.contacto, cv.nombre, cv.registro_id, cv.responsable, g.responsable_id ficha_resp,
           public._conta_crm_conversacion_cliente(cv.id) party
      from public.conta_crm_canal_conversacion cv
      join public.conta_crm_registro g on g.id = cv.registro_id and g.archivado_at is null
     where cv.estado = 'sin_contestar' and cv.avisada_at is null and cv.ultima_entrada_at < now() - p_plazo
       -- Lo de hace más de 3 días (lo que trae la primera lectura de un buzón) está en la bandeja, pero no se avisa.
       and cv.ultima_entrada_at > now() - interval '3 days'
     order by cv.ultima_entrada_at
     limit 500
     for update of cv skip locked
  loop
    -- CRMREP · Una tarea por hilo: con una automática abierta en la conversación, no se crea la «Contestar a…».
    if exists (select 1 from public.conta_crm_tarea t where t.account_id = c.account_id and t.conversacion_id = c.id
                 and t.origen = 'automatica' and t.hecha_at is null and t.archivado_at is null) then
      update public.conta_crm_canal_conversacion set avisada_at = now() where id = c.id;
      continue;
    end if;
    -- CRMREP · Quién: la persona de la conversación (la tomó en la Bandeja); si no, el respaldo; si no, la de la ficha.
    v_resp := case when public._conta_crm_usuario_activo(c.account_id, c.responsable) then c.responsable end;
    if v_resp is null then
      select r.user_id into v_resp from public._conta_crm_responsable_tarea(c.account_id, c.party, 'general', null) r;
    end if;
    if v_resp is null and public._conta_crm_usuario_activo(c.account_id, c.ficha_resp) then v_resp := c.ficha_resp; end if;
    insert into public.conta_crm_tarea (account_id, registro_id, party_id, conversacion_id, titulo, detalle, vence_at, responsable_id)
    values (c.account_id, c.registro_id, c.party, c.id,
            left('Contestar a ' || coalesce(nullif(btrim(c.nombre), ''), c.contacto) || case when c.canal = 'whatsapp' then ' (WhatsApp)' else ' (correo)' end, 200),
            'Lleva más de ' || extract(epoch from p_plazo)::int / 3600 || ' h sin contestar en la bandeja del CRM.', now(), v_resp)
    returning id into v_tarea;
    update public.conta_crm_canal_conversacion set avisada_at = now(), aviso_tarea_id = v_tarea where id = c.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.conta_crm_canal_avisar(interval) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_avisar(interval) to service_role;


-- ── 3 · El emparejamiento con Bitrix24: la unión a mano manda (misma firma) ─────────────────────────────────────────
select public._respaldar_funcion('public.conta_crm_bitrix_usuarios(uuid,jsonb)', '20261217T2235_crmrep_reparto_en_caliente');
create or replace function public.conta_crm_bitrix_usuarios(p_cuenta uuid, p_usuarios jsonb)
returns jsonb language plpgsql security definer set search_path = public, auth as $$
declare v_n int;
begin
  insert into public.conta_crm_bitrix_usuario (account_id, bitrix_id, nombre, correo, activo, user_id, leido_at)
  select p_cuenta, x ->> 'id', nullif(trim(x ->> 'nombre'), ''), lower(nullif(trim(x ->> 'correo'), '')), (x ->> 'activo')::boolean,
         public._conta_crm_bitrix_usuario_de(p_cuenta, x ->> 'id', x ->> 'correo'),
         now()
    from jsonb_array_elements(p_usuarios) x where nullif(x ->> 'id', '') is not null
  on conflict (account_id, bitrix_id) do update
     set nombre = excluded.nombre, correo = excluded.correo, activo = excluded.activo, user_id = excluded.user_id, leido_at = now();
  get diagnostics v_n = row_count;
  return jsonb_build_object('usuarios', v_n);
end $$;


