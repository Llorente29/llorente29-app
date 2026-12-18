-- GDR1d · La alarma del guardado en Drive. Solo AÑADE: una función de vigilancia y su reloj (cada 15 minutos).
-- Avisa (por la cola de avisos del sistema, con ventana de silencio de 6 h por situación) cuando, con el guardado encendido:
--   · la última pasada que acabó bien tiene más de 30 minutos (las pasadas son cada 5: algo la está matando o parando),
--   · hay correos de clientes esperando desde hace más de 1 hora (el atasco del 17-18/12 habría saltado a las 24 minutos),
--   · la última pasada acabó con un fallo (permiso de Google, carpeta CLIENTES, etc.),
--   · hay correos apartados tras 3 intentos (hay que mirarlos a mano).
create or replace function public._conta_drive_guardar_vigia() returns integer
language plpgsql security definer set search_path = public as $$
declare c record; v_esperando int; v_apartados int; v_lineas text; v_n int := 0;
begin
  for c in select * from public.conta_drive_conexion where activa and estado = 'conectada' loop
    v_lineas := '';
    select count(*) into v_esperando from jsonb_array_elements(public._conta_drive_correos_pendientes(c.account_id, 100)) x
     where (x->>'momento_at')::timestamptz < now() - interval '1 hour';
    select count(*) into v_apartados from public.conta_drive_mensaje where account_id = c.account_id and resultado = 'error' and intentos >= 3;
    if c.ultima_pasada_at is null or c.ultima_pasada_at < now() - interval '30 minutes' then
      v_lineas := v_lineas || '· La última pasada que acabó bien fue ' || coalesce(to_char(c.ultima_pasada_at at time zone 'Europe/Madrid', 'DD/MM HH24:MI'), 'ninguna')
                  || ' (hora de Madrid). Las pasadas son cada 5 minutos: algo la está parando o matando.' || chr(10);
    end if;
    if v_esperando > 0 then
      v_lineas := v_lineas || '· ' || v_esperando || ' correo(s) de clientes llevan más de 1 hora esperando a copiarse en Drive.' || chr(10);
    end if;
    if coalesce(c.ultimo_fallo, '') <> '' then
      v_lineas := v_lineas || '· La última pasada acabó con un fallo: ' || left(c.ultimo_fallo, 300) || chr(10);
    end if;
    if v_apartados > 0 then
      v_lineas := v_lineas || '· ' || v_apartados || ' correo(s) se han apartado tras 3 intentos fallidos: hay que mirarlos a mano.' || chr(10);
    end if;
    if v_lineas <> '' then
      perform public._queue_system_alert(
        'drive_guardar',
        'El guardado de facturas en Drive no va bien',
        'Guardar en Drive (contacto@ → CLIENTES):' || chr(10) || chr(10) || v_lineas || chr(10)
          || 'Se ve en Puerta › Documentos › «Guardar en Drive…». No se ha borrado nada en Drive.',
        'drive_guardar_' || c.account_id || '_' || md5(v_lineas), interval '6 hours');
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;
revoke all on function public._conta_drive_guardar_vigia() from public, anon, authenticated;
grant execute on function public._conta_drive_guardar_vigia() to service_role;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-drive-guardar-vigia') then perform cron.unschedule('conta-drive-guardar-vigia'); end if;
    perform cron.schedule('conta-drive-guardar-vigia', '*/15 * * * *', $cron$select public._conta_drive_guardar_vigia()$cron$);
  end if;
end $$;
