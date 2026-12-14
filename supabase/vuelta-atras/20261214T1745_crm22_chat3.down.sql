-- supabase/vuelta-atras/20261214T1745_crm22_chat3.down.sql
--
-- CRM22 · Vuelta atrás de la 1745 (después de la de la 1746): fuera el reloj, las tablas y las funciones nuevas. Los
-- resúmenes guardados, los dispositivos suscritos y la cola del móvil se pierden: nacen con esta tanda. La clave
-- sin prueba con datos: la tanda crea sus propias tablas (no hay datos anteriores que conservar); probada en la base local bajando 1746 y 1745, subiendo otra vez y repitiendo la prueba de staging en verde.
-- privada del Vault (crm_push_vapid_privada) se borra también: sin la pública no sirve.
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-crm-push') then perform cron.unschedule('conta-crm-push'); end if;
  end if;
  if to_regclass('vault.secrets') is not null then
    execute 'delete from vault.secrets where name = $1' using 'crm_push_vapid_privada';
  end if;
end $$;
drop function if exists public.conta_crm_push_minuto();
drop function if exists public.conta_crm_push_resultado(bigint, integer, text, text[], text[]);
drop function if exists public.conta_crm_push_reclamar(integer);
drop function if exists public.conta_crm_push_probar(uuid);
drop function if exists public._conta_crm_push_encolar(uuid, uuid, text, text, text, uuid);
drop function if exists public._conta_crm_push_despertar();
drop function if exists public.conta_crm_push_quitar(text);
drop function if exists public.conta_crm_push_suscribir(uuid, text, text, text, text);
drop function if exists public._conta_crm_push_claves();
drop function if exists public._conta_crm_push_guardar_claves(text, text);
drop function if exists public.conta_crm_push_clave();
drop table if exists public.conta_crm_push_cola;
drop table if exists public.conta_crm_push_suscripcion;
drop table if exists public.conta_crm_push_ajuste;
drop function if exists public.conta_crm_chat_resumen_ultimo(uuid, text, uuid, uuid);
drop function if exists public.conta_crm_chat_resumen_guardar(uuid, text, uuid, uuid, jsonb, integer, text, integer, integer);
drop function if exists public.conta_crm_chat_resumen_material(uuid, text, uuid, uuid, timestamptz);
drop function if exists public._conta_crm_chat_resumen_tope();
drop table if exists public.conta_crm_chat_resumen;
