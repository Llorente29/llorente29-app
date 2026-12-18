-- cambia: public._conta_drive_guardado_apuntar · prueba: supabase/staging/sql/20261218_nckrhm_gdr1c_prueba.sql
--
-- GDR1c · Un correo con adjuntos que mata la pasada (546) dejaba el guardado en Drive atascado: volvía a ser el primero de la cola
-- en cada pasada, nunca llegaba a los demás y apuntaba cada fichero como «repetido» una y otra vez (978 filas en 20 horas).
--   · _conta_drive_mensaje_devolver_intento (NUEVA): devuelve el intento que la edge apunta antes de tocar el correo, para los
--     casos que no son culpa del correo (caída de Google, sin tiempo en la pasada).
--   · _conta_drive_guardado_apuntar (misma firma, respaldada): un fichero repetido de un correo YA apuntado como repetido
--     (mismo correo, nombre y contenido) no crea otra fila.
-- No borra ni mueve ninguna fila. Nada en el camino del pedido.
select public._respaldar_funcion('public._conta_drive_guardado_apuntar(jsonb)', '20261218T2015_nckrhm_gdr1c_atasco');

create or replace function public._conta_drive_mensaje_devolver_intento(p_mensaje uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.conta_drive_mensaje where mensaje_id = p_mensaje and resultado = 'error' and intentos <= 1;
  update public.conta_drive_mensaje set intentos = intentos - 1 where mensaje_id = p_mensaje and resultado = 'error' and intentos > 1;
end $$;
revoke all on function public._conta_drive_mensaje_devolver_intento(uuid) from public, anon, authenticated;
grant execute on function public._conta_drive_mensaje_devolver_intento(uuid) to service_role;

create or replace function public._conta_drive_guardado_apuntar(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cuenta uuid := (p->>'cuenta')::uuid; v_id uuid; v_ya uuid; v_carp record;
begin
  if p->>'sha256' is not null then
    select id into v_ya from public.conta_drive_guardado
     where folder_id = p->>'folder_id' and sha256 = p->>'sha256' and estado = 'guardado' limit 1;
    if v_ya is not null and p->>'id' is not null then
      update public.conta_drive_guardado set estado = 'repetido', motivo = 'Ya estaba guardado en la carpeta.', sha256 = p->>'sha256',
             folder_id = p->>'folder_id', guardado_at = now() where id = (p->>'id')::uuid and account_id = v_cuenta;
      return jsonb_build_object('estado', 'repetido');
    elsif v_ya is not null then
      -- GDR1c · el mismo fichero del mismo correo ya apuntado como repetido: no se apunta otra vez.
      if exists (select 1 from public.conta_drive_guardado g where g.account_id = v_cuenta and g.estado = 'repetido'
                  and g.mensaje_id is not distinct from nullif(p->>'mensaje', '')::uuid and g.nombre = left(p->>'nombre', 300)
                  and g.sha256 = p->>'sha256' and g.folder_id = p->>'folder_id') then
        return jsonb_build_object('estado', 'repetido');
      end if;
      insert into public.conta_drive_guardado (account_id, party_id, origen, mensaje_id, nombre, tipo, bytes, sha256, estado, motivo, folder_id, guardado_at)
      values (v_cuenta, (p->>'party')::uuid, p->>'origen', nullif(p->>'mensaje', '')::uuid, left(p->>'nombre', 300), p->>'tipo',
              nullif(p->>'bytes', '')::int, p->>'sha256', 'repetido', 'Ya estaba guardado en la carpeta.', p->>'folder_id', now());
      return jsonb_build_object('estado', 'repetido');
    end if;
  end if;
  if p->>'id' is not null then
    update public.conta_drive_guardado set estado = 'guardado', sha256 = coalesce(p->>'sha256', sha256), folder_id = p->>'folder_id', drive_id = p->>'drive_id', ruta_drive = p->>'ruta_drive',
           guardado_at = now(), motivo = null where id = (p->>'id')::uuid and account_id = v_cuenta returning id into v_id;
  end if;
  if v_id is null then
    insert into public.conta_drive_guardado (account_id, party_id, origen, mensaje_id, nombre, tipo, bytes, sha256, estado, folder_id, drive_id, ruta_drive, guardado_at)
    values (v_cuenta, (p->>'party')::uuid, p->>'origen', nullif(p->>'mensaje', '')::uuid, left(p->>'nombre', 300), p->>'tipo',
            nullif(p->>'bytes', '')::int, p->>'sha256', 'guardado', p->>'folder_id', p->>'drive_id', p->>'ruta_drive', now()) returning id into v_id;
  end if;
  -- Si ese contenido ya entró en la bandeja por otro lado, el lector de esa carpeta no lo baja otra vez (id + md5).
  if p->>'sha256' is not null and coalesce(p->>'drive_id', '') <> '' and exists (
       select 1 from public.document_inbox i where i.account_id = v_cuenta and i.sha256 = p->>'sha256' and i.status <> 'descartado') then
    for v_carp in select id, company_id, account_id from public.conta_drive_carpeta where account_id = v_cuenta and folder_id = p->>'folder_id' loop
      insert into public.conta_drive_fichero (carpeta_id, account_id, company_id, drive_id, md5, nombre, ruta, estado, texto)
      values (v_carp.id, v_carp.account_id, v_carp.company_id, p->>'drive_id', coalesce(p->>'md5', ''), left(p->>'nombre', 300),
              p->>'ruta_drive', 'repetido', 'Copiado por GDR1: ya estaba en la bandeja.')
      on conflict (carpeta_id, drive_id, md5) do nothing;
    end loop;
  end if;
  return jsonb_build_object('estado', 'guardado', 'id', v_id);
end $$;
