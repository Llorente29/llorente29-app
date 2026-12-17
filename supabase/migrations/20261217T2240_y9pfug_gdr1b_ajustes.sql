-- cambia: public.conta_drive_guardar · prueba: supabase/staging/sql/20261217_y9pfug_gdr1b_prueba.sql
-- cambia: public.conta_drive_conexion_ajustar · prueba: supabase/staging/sql/20261217_y9pfug_gdr1b_prueba.sql
--
-- GDR1b · Los puntos menores de la revisión en Opus del #1284 (GDR1), que no se podían arreglar sin tocar la base:
--   · conta_drive_cliente: una carpeta de Drive, un cliente por cuenta (índice único). Nueva, sin filas todavía: no puede chocar.
--   · conta_drive_guardar: sin carrera al encolar (insert … on conflict do nothing) y la ruta del fichero tiene que ser de la
--     cuenta (empieza por «<cuenta>/»): ese es el contrato para quien la llame (WhatsApp, cuenta B).
--   · conta_drive_conexion_ajustar: «guardar_desde» solo se reinicia al encender por PRIMERA vez (antes, en cada encendido).
-- Cambian dos funciones de GDR1 con la misma firma (se respaldan; la vuelta atrás las restaura). Sin datos que mover.
select public._respaldar_funcion('public.conta_drive_guardar(uuid,uuid,text,text,text,text,text)', '20261217T2240_y9pfug_gdr1b_ajustes');
select public._respaldar_funcion('public.conta_drive_conexion_ajustar(uuid,text,text,boolean,text)', '20261217T2240_y9pfug_gdr1b_ajustes');

create unique index if not exists conta_drive_cliente_carpeta_unica on public.conta_drive_cliente (account_id, folder_id);

create or replace function public.conta_drive_guardar(p_cuenta uuid, p_party uuid, p_origen text, p_ruta_storage text,
                                                       p_nombre text, p_tipo text, p_sha256 text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ya uuid;
begin
  if p_origen not in ('correo', 'whatsapp') then raise exception 'Origen que no vale: %.', p_origen using errcode = '22023'; end if;
  if coalesce(btrim(p_ruta_storage), '') = '' or coalesce(btrim(p_nombre), '') = '' then
    raise exception 'Falta el fichero.' using errcode = '22023';
  end if;
  if left(p_ruta_storage, length(p_cuenta::text) + 1) <> p_cuenta::text || '/' then
    raise exception 'La ruta del fichero tiene que empezar por «%/» (la carpeta de la cuenta en el bucket).', p_cuenta using errcode = '22023';
  end if;
  if not exists (select 1 from public.party where id = p_party and account_id = p_cuenta) then
    raise exception 'Ese cliente no es de esta cuenta.' using errcode = 'P0002';
  end if;
  insert into public.conta_drive_guardado (account_id, party_id, origen, nombre, tipo, sha256, ruta_storage)
  values (p_cuenta, p_party, p_origen, left(p_nombre, 300), p_tipo, p_sha256, p_ruta_storage)
  on conflict (account_id, party_id, sha256) where estado = 'pendiente' and sha256 is not null do nothing
  returning id into v_id;
  if v_id is not null then return jsonb_build_object('id', v_id, 'ya_estaba', false); end if;
  select id into v_ya from public.conta_drive_guardado
   where account_id = p_cuenta and party_id = p_party and sha256 = p_sha256 and estado in ('pendiente', 'guardado') limit 1;
  return jsonb_build_object('id', v_ya, 'ya_estaba', true);
end $$;
revoke all on function public.conta_drive_guardar(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.conta_drive_guardar(uuid, uuid, text, text, text, text, text) to service_role;

create or replace function public.conta_drive_conexion_ajustar(p_cuenta uuid, p_carpeta_madre text, p_nombre text, p_activa boolean,
                                                               p_quien_nombre text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.current_user_is_admin_or_manager_of(p_cuenta) then
    raise exception 'Solo un administrador o un encargado de la cuenta.' using errcode = '42501';
  end if;
  if p_carpeta_madre is not null and p_carpeta_madre !~ '^[A-Za-z0-9_-]{10,100}$' then
    raise exception 'Eso no es el id de una carpeta de Drive.' using errcode = '22023';
  end if;
  insert into public.conta_drive_conexion (account_id, carpeta_madre_id, carpeta_madre_nombre, activa, cambiada_por)
  values (p_cuenta, p_carpeta_madre, nullif(btrim(p_nombre), ''), coalesce(p_activa, false), p_quien_nombre)
  on conflict (account_id) do update set
    carpeta_madre_id = coalesce(excluded.carpeta_madre_id, conta_drive_conexion.carpeta_madre_id),
    carpeta_madre_nombre = case when excluded.carpeta_madre_id is not null then excluded.carpeta_madre_nombre else conta_drive_conexion.carpeta_madre_nombre end,
    activa = case when p_activa is null then conta_drive_conexion.activa else p_activa end,
    -- Solo al encender por primera vez (aún sin ninguna pasada): lo anterior a ese momento no se copia.
    guardar_desde = case when p_activa is true and not conta_drive_conexion.activa and conta_drive_conexion.ultima_pasada_at is null
                         then now() else conta_drive_conexion.guardar_desde end,
    cambiada_at = now(), cambiada_por = p_quien_nombre;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.conta_drive_conexion_ajustar(uuid, text, text, boolean, text) from public, anon;
grant execute on function public.conta_drive_conexion_ajustar(uuid, text, text, boolean, text) to authenticated, service_role;
