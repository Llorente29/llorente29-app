-- supabase/staging/sql/20261218_nckrhm_gdr1d_prueba.sql
-- GDR1d · Prueba de la 20261218T2100: la vigilancia no falla y avisa si la última pasada es vieja. Transacción que se revierte.
-- Nombra: public._conta_drive_guardar_vigia.
begin;
do $$
declare v_acc uuid; v_n int; v_antes int; v_despues int;
begin
  select id into v_acc from public.accounts limit 1;
  perform public._conta_drive_guardar_vigia();  -- sin conexión encendida: no hace nada y no falla
  select count(*) into v_antes from public.system_alert_queue where kind = 'drive_guardar';
  insert into public.conta_drive_conexion (account_id, estado, activa, ultima_pasada_at)
  values (v_acc, 'conectada', true, now() - interval '3 hours')
  on conflict (account_id) do update set estado = 'conectada', activa = true, ultima_pasada_at = now() - interval '3 hours';
  v_n := public._conta_drive_guardar_vigia();
  assert v_n >= 1, 'una pasada de hace 3 horas tiene que avisar';
  select count(*) into v_despues from public.system_alert_queue where kind = 'drive_guardar';
  assert v_despues = v_antes + 1, 'se encola un aviso';
  perform public._conta_drive_guardar_vigia();
  assert (select count(*) from public.system_alert_queue where kind = 'drive_guardar') = v_despues, 'el mismo aviso no se repite (ventana de silencio)';
  update public.conta_drive_conexion set ultima_pasada_at = now(), ultimo_fallo = null where account_id = v_acc;
  raise notice 'GDR1d · prueba en verde';
end $$;
rollback;
