-- supabase/migrations/20270102T1100_b8ucmc_ctl3_resumen_del_control.sql
--
-- CTL3 · QUE LA RECUPERACIÓN NO SE PARE (Julio, 02/01/2027: «están entrando, muy despacio»). Medido: la pasada trabaja menos de 2 minutos de cada 5
-- y, cuando Google no contesta, se pierden 10 o 15 minutos (5 veces en 3 horas).
--   · _conta_drive_hay_atraso (NUEVA): si queda correo por cuadrar o ficheros en cola sin una pasada en marcha.
--   · El reloj mira cada minuto. Sin atraso se pasa cada 5 minutos, igual que antes; con atraso, una pasada detrás de otra.
--   · El candado de una pasada colgada baja de 10 a 7 minutos: la función no vive más de 400 segundos, así que nunca se pisan dos.
--   · Lo apartado por un formato desconocido o por parecer una firma con nombre de foto se vuelve a mirar: la función ya lo copia.
--   · _conta_drive_control_resumen (NUEVA): qué ha pasado con cada adjunto y por qué. Solo lee.
-- cambia: public._conta_drive_guardar_tomar(uuid) · prueba: supabase/staging/sql/20270102_b8ucmc_ctl3_prueba.sql
-- cambia: public._conta_drive_guardar_despertar() · prueba: supabase/staging/sql/20270102_b8ucmc_ctl3_prueba.sql
-- cambia: public._conta_drive_control_reintentar(uuid, integer) · prueba: supabase/staging/sql/20270102_b8ucmc_ctl3_prueba.sql
-- No borra ni mueve nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1100_b8ucmc_ctl3_resumen_del_control.down.sql

set local lock_timeout = '5s';
select public._respaldar_funcion('public._conta_drive_guardar_tomar(uuid)', '20270102T1100_b8ucmc_ctl3_resumen_del_control');
select public._respaldar_funcion('public._conta_drive_guardar_despertar()', '20270102T1100_b8ucmc_ctl3_resumen_del_control');
select public._respaldar_funcion('public._conta_drive_control_reintentar(uuid, integer)', '20270102T1100_b8ucmc_ctl3_resumen_del_control');

create or replace function public._conta_drive_control_resumen(p_cuenta uuid, p_desde timestamptz) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('que', q.e, 'motivo', q.m, 'cuantos', q.n) order by q.n desc), '[]'::jsonb) from (
    select a ->> 'e' e, a ->> 'm' m, count(*) n
      from public.conta_drive_correo c cross join lateral jsonb_array_elements(c.adjuntos) a
     where c.account_id = p_cuenta and c.momento_at >= p_desde group by 1, 2) q
$$;
comment on function public._conta_drive_control_resumen(uuid, timestamptz) is 'CTL3 · Los adjuntos del correo desde un día, contados por lo que ha pasado con ellos y su motivo. Solo lee.';
revoke all on function public._conta_drive_control_resumen(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public._conta_drive_control_resumen(uuid, timestamptz) to service_role;

-- ¿Queda algo por traer en una cuenta encendida que no esté ya trabajando?
create or replace function public._conta_drive_hay_atraso() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conta_drive_conexion c where c.activa and c.estado = 'conectada'
    and (c.pasando_at is null or c.pasando_at < now() - interval '7 minutes')
    and c.ultimo_fallo is null -- si la última falló (Google caído, sin permiso), no se insiste cada minuto
    and (c.control_entero_at is null
      or exists (select 1 from public.conta_drive_correo d join public.conta_crm_canal_buzon b on b.id = d.buzon_id and b.estado = 'conectada'
                  where d.account_id = c.account_id and d.estado in ('reintentar', 'mirando')
                    and not exists (select 1 from public.conta_drive_proveedor_correo pc where pc.buzon_id = d.buzon_id and pc.gmail_id = d.gmail_id and pc.resultado = 'error' and pc.intentos < 3))
      or exists (select 1 from public.conta_drive_whatsapp w where w.account_id = c.account_id and w.estado in ('reintentar', 'mirando'))))
$$;
revoke all on function public._conta_drive_hay_atraso() from public, anon, authenticated;
grant execute on function public._conta_drive_hay_atraso() to service_role;

create or replace function public._conta_drive_guardar_tomar(p_cuenta uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  update public.conta_drive_conexion set pasando_at = now()
   where account_id = p_cuenta and (pasando_at is null or pasando_at < now() - interval '7 minutes');
  get diagnostics v = row_count;
  return v = 1;
end $$;

create or replace function public._conta_drive_guardar_despertar() returns void
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if not exists (select 1 from public.conta_drive_conexion where activa and estado = 'conectada') then return; end if;
  -- CTL3 · Cada 5 minutos como siempre; con trabajo atrasado, en cuanto acaba una pasada empieza la siguiente.
  if extract(minute from now())::int % 5 <> 0 and not public._conta_drive_hay_atraso() then return; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    raise warning 'GDR1 · sin cron_secret o sin pg_net: no se despierta conta-drive-guardar';
    return;
  end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-drive-guardar',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto),
    body := jsonb_build_object('accion', 'reloj'), timeout_milliseconds := 300000);
end $$;

create or replace function public._conta_drive_control_reintentar(p_cuenta uuid, p_limite integer default 15) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  update public.conta_drive_correo set estado = 'falta', motivo = 'fallo' where account_id = p_cuenta and estado = 'mirando' and intentos >= 3;
  -- Lo que falló pudo ser Google caído: se vuelve a probar solo, cada 6 horas.
  update public.conta_drive_correo set estado = 'reintentar', intentos = 0 where account_id = p_cuenta and estado = 'falta' and motivo = 'fallo' and visto_at < now() - interval '6 hours';
  -- CTL3 · Lo que se apartó por un formato desconocido, o por parecer una firma con nombre de foto o de tique, ahora se copia: se vuelve a mirar una vez.
  update public.conta_drive_correo d set estado = 'reintentar', intentos = 0 where d.account_id = p_cuenta and d.party_id is not null
     and (d.estado = 'completo' or (d.estado in ('falta', 'otros') and d.motivo = 'adjuntos')) and d.visto_at < now() - interval '6 hours'
     and not exists (select 1 from public.conta_drive_proveedor_correo pc where pc.buzon_id = d.buzon_id and pc.gmail_id = d.gmail_id)
     and exists (select 1 from jsonb_array_elements(d.adjuntos) a where (a ->> 'e' = 'falta' and a ->> 'm' = 'formato')
           or (a ->> 'e' = 'logo' and a ->> 'm' = 'logo' and a ->> 'n' ~* '(^(img[_-]?[0-9]|pxl_|photo|foto|20[0-9]{2})|ticket|tique|factura|\mfra\M|scan|escane|whatsapp|recibo)'));
  -- La carpeta que no estaba clara ya lo está: lo de ese cliente sigue solo.
  update public.conta_drive_correo d set estado = 'reintentar', intentos = 0 where d.account_id = p_cuenta and d.estado = 'falta' and d.motivo = 'carpeta_dudosa'
     and exists (select 1 from public.conta_drive_cliente k where k.account_id = p_cuenta and k.party_id = d.party_id);
  with cola as (
    select c.buzon_id, c.gmail_id from public.conta_drive_correo c
     where c.account_id = p_cuenta and c.estado = 'falta' and c.motivo in ('sin_cliente', 'varios_clientes', 'automatico', 'despacho') order by c.repasado_at limit 60
  ), mirados as materialized (
    select c.buzon_id, c.gmail_id, public._conta_drive_control_cliente(p_cuenta, c.de, c.buzon_id, c.gmail_id) ->> 'party' is not null as ya
      from public.conta_drive_correo c join cola on c.buzon_id = cola.buzon_id and c.gmail_id = cola.gmail_id
  )
  update public.conta_drive_correo c set repasado_at = now(), estado = case when m.ya then 'reintentar' else c.estado end, intentos = case when m.ya then 0 else c.intentos end
    from mirados m where c.buzon_id = m.buzon_id and c.gmail_id = m.gmail_id;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v from (
    select c.buzon_id, c.gmail_id, c.mensaje_id, c.party_id, c.adjuntos, c.crear_carpeta, pc.resultado as proveedor from public.conta_drive_correo c
      join public.conta_crm_canal_buzon b on b.id = c.buzon_id and b.estado = 'conectada'
      left join public.conta_drive_proveedor_correo pc on pc.buzon_id = c.buzon_id and pc.gmail_id = c.gmail_id
     where c.account_id = p_cuenta and c.estado in ('reintentar', 'mirando')
       and not coalesce(pc.resultado = 'error' and pc.intentos < 3, false) -- ese lo está acabando la pasada de proveedores
     order by c.estado = 'mirando', c.visto_at limit greatest(1, least(coalesce(p_limite, 15), 50))) x;
  return v;
end $$;

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-drive-guardar') then perform cron.unschedule('conta-drive-guardar'); end if;
    perform cron.schedule('conta-drive-guardar', '* * * * *', $cron$select public._conta_drive_guardar_despertar()$cron$);
  end if;
end $$;
