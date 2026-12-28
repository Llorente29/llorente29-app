-- supabase/vuelta-atras/20261229T0230_lfbg0u_emc10_del_despacho_en_sociedades.down.sql
-- EMC10 · vuelta atrás: fuera el cron y las seis funciones añadidas, y _conta_erp10_parecido como estaba. Lo ya apuntado se queda; cada una se devuelve con «Deshacer» (conta_apuntada_sola_deshacer).
-- sin prueba con datos: solo quita lo que añade la 0230 y no toca ninguna fila (pasada en local detrás de la prueba).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-del-despacho-apuntar') then perform cron.unschedule('conta-del-despacho-apuntar'); end if;
  end if;
end $$;
select public._restaurar_funcion('public._conta_erp10_parecido(uuid,jsonb,jsonb,text[])', '20261229T0230_lfbg0u_emc10_del_despacho_en_sociedades');
drop function if exists public.conta_del_despacho_apuntar_todas(integer);
drop function if exists public._conta_del_despacho_apuntar(uuid);
drop function if exists public._conta_del_despacho_segura(uuid);
drop function if exists public._conta_asiento_de_otra_emitida(uuid, uuid);
drop function if exists public._conta_numero_de_otra_emitida(uuid, text, date, numeric);
drop function if exists public._conta_dice_numero(text, text, bigint);
