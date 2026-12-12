-- supabase/vuelta-atras/20261211T1915_crm05_copia_bitrix.down.sql
--
-- CRM05 · Vuelta atrás de la 1915: quita el trabajo de pg_cron, las funciones y las tablas de la copia, el disparador
-- de solo lectura, lo copiado de Bitrix24 (fichas, pasos, embudos y tipos con externo_id: se vuelve a copiar entero
-- cuando se aplique otra vez) y las columnas externo_*. Una ficha hecha a mano que la copia unió vuelve a ser solo de
-- Sumied (se le quita el origen externo, no se borra). Al final, los permisos de ERP10 se vuelven a clasificar.
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-bitrix-copia') then perform cron.unschedule('conta-crm-bitrix-copia'); end if;
  end if;
end $$;
drop trigger if exists conta_crm_registro_externo on public.conta_crm_registro;
drop trigger if exists conta_crm_embudo_externo on public.conta_crm_embudo;
drop trigger if exists conta_crm_paso_externo on public.conta_crm_paso;
-- Las unidas: tenían historial hecho en Sumied antes de la copia (origen distinto de copia_bitrix al crearse).
update public.conta_crm_registro r set externo_crm = null, externo_id = null, externo_url = null, externo_borrado_at = null
 where r.externo_id is not null and r.origen is distinct from 'bitrix24';
delete from public.conta_crm_registro where externo_crm = 'bitrix24';
delete from public.conta_crm_paso where externo_crm = 'bitrix24';
delete from public.conta_crm_embudo where externo_crm = 'bitrix24';
delete from public.conta_crm_objeto where externo_crm = 'bitrix24';
drop function if exists public.conta_crm_bitrix_ahora(uuid);
drop function if exists public._conta_crm_bitrix_despertar(uuid);
drop function if exists public.conta_crm_bitrix_encender(uuid, boolean);
drop function if exists public.conta_crm_bitrix_estado(uuid);
drop function if exists public.conta_crm_bitrix_proyectar(uuid, int);
drop function if exists public.conta_crm_bitrix_usuarios(uuid, jsonb);
drop function if exists public.conta_crm_bitrix_guardar(uuid, text, jsonb);
drop function if exists public.conta_crm_bitrix_terminar(uuid, jsonb, jsonb, text, boolean);
drop function if exists public.conta_crm_bitrix_empezar(uuid, int);
drop function if exists public._conta_crm_externo_solo_lectura();
drop table if exists public.conta_crm_bitrix_usuario;
drop table if exists public.conta_crm_bitrix_crudo;
drop table if exists public.conta_crm_bitrix_copia;
drop index if exists public.conta_crm_registro_externo_key;
drop index if exists public.conta_crm_paso_externo_key;
drop index if exists public.conta_crm_embudo_externo_key;
drop index if exists public.conta_crm_objeto_externo_key;
alter table public.conta_crm_registro drop column if exists externo_borrado_at, drop column if exists externo_url,
  drop column if exists externo_id, drop column if exists externo_crm;
alter table public.conta_crm_paso drop column if exists externo_id, drop column if exists externo_crm;
alter table public.conta_crm_embudo drop column if exists externo_id, drop column if exists externo_crm;
alter table public.conta_crm_objeto drop column if exists externo_id, drop column if exists externo_crm;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
