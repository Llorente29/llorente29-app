-- supabase/migrations/20261218T1401_cbv3_cobranza_carta_guardar.sql
-- cambia: public.conta_crm_cobranza_gestion_guardar · prueba: supabase/staging/sql/20261218_cbv3_cobranza_carta_prueba.sql
--
-- CBV3 · Cobranza viva, entrega 3 (2 de 2): «carta» como gestión. Va DESPUÉS de la 1400.
--   · QUITA la restricción de tipo de la 1030 (conta_crm_cobranza_gestion_tipo_check, la de los cuatro tipos). Ya está la
--     de la 1400 (conta_crm_cobranza_gestion_tipo_ck), que admite los mismos cuatro y «carta»: ninguna fila deja de cumplir.
--     Pide «autorizo».
--   · CAMBIA conta_crm_cobranza_gestion_guardar (mismos parámetros: CREATE OR REPLACE, sin sobrecarga, regla 2): admite
--     «carta», que lleva en la nota el texto con el que contestó el envío. Lo demás, igual que en la 1030. La de antes se
--     guarda (_respaldar_funcion) y la vuelta atrás la restaura byte a byte.
-- La carta NO la manda la base ni esta función: la manda conta-recobro-enviar (cuenta A), sin cambiar nada suyo.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1401_cbv3_cobranza_carta_guardar.down.sql
set local lock_timeout = '20s';

select public._respaldar_funcion('public.conta_crm_cobranza_gestion_guardar(uuid,uuid,text,date,uuid,text)', '20261218T1401_cbv3_cobranza_carta_guardar');

alter table public.conta_crm_cobranza_gestion drop constraint if exists conta_crm_cobranza_gestion_tipo_check;

create or replace function public.conta_crm_cobranza_gestion_guardar(
  p_tarea uuid, p_party uuid, p_tipo text, p_fecha date default null, p_archivo uuid default null, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m public.conta_crm_cobranza_mes; v_id uuid; v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_nombre text;
begin
  select * into m from public.conta_crm_cobranza_mes where tarea_id = p_tarea;
  if m.id is null then
    raise exception 'Esa tarea no es de cobranza.' using errcode = 'P0002';
  end if;
  if auth.uid() is not null and (not (m.account_id = any (public.current_user_account_ids()::uuid[]))
                                 or not public._conta_crm_tarea_permiso(p_tarea, true)) then
    raise exception 'No puedes apuntar gestiones en esta tarea.' using errcode = '42501';
  end if;
  select p.name into v_nombre from public.party p where p.id = p_party and p.account_id = m.account_id;
  if not found then
    raise exception 'Ese cliente no es de esta cuenta.' using errcode = '42501';
  end if;
  if coalesce(p_tipo, '') not in ('promesa', 'justificante', 'confirmado', 'llamada', 'carta') then
    raise exception 'La gestión es promesa, justificante, confirmado, llamada o carta.' using errcode = '22023';
  end if;
  if p_tipo = 'promesa' and (p_fecha is null or p_fecha < v_hoy) then
    raise exception 'La promesa de pago lleva una fecha de hoy en adelante.' using errcode = '22023';
  end if;
  if p_tipo = 'justificante' and not exists (
       select 1 from public.conta_crm_archivo a
        where a.id = p_archivo and a.account_id = m.account_id and a.borrado_at is null
          and a.objeto = 'tarea' and a.objeto_id = p_tarea) then
    raise exception 'El justificante no está subido a esta tarea.' using errcode = '22023';
  end if;
  if p_tipo = 'llamada' and v_nota is null then
    raise exception 'Cuenta en una línea qué se habló en la llamada.' using errcode = '22023';
  end if;
  if p_tipo = 'carta' and v_nota is null then
    raise exception 'La carta lleva lo que contestó el envío.' using errcode = '22023';
  end if;
  insert into public.conta_crm_cobranza_gestion (account_id, tarea_id, party_id, tipo, fecha_promesa, archivo_id, nota, creado_por)
  values (m.account_id, p_tarea, p_party, p_tipo,
          case when p_tipo = 'promesa' then p_fecha end,
          case when p_tipo = 'justificante' then p_archivo end,
          v_nota, auth.uid())
  returning id into v_id;
  if p_tipo = 'llamada' then
    perform public.conta_crm_cliente_nota_guardar(m.account_id, p_party, null, 'llamada', 'Cobranza · ' || v_nota, null);
  end if;
  return jsonb_build_object('id', v_id, 'tipo', p_tipo, 'cliente', v_nombre);
end $$;

revoke all on function public.conta_crm_cobranza_gestion_guardar(uuid, uuid, text, date, uuid, text) from public, anon;
grant execute on function public.conta_crm_cobranza_gestion_guardar(uuid, uuid, text, date, uuid, text) to authenticated, service_role;
