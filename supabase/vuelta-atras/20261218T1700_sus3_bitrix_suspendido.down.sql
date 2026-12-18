-- supabase/vuelta-atras/20261218T1700_sus3_bitrix_suspendido.down.sql
-- SUS3 · Vuelta atrás de la 1700 (después de la 1701): fuera las funciones y las dos tablas nuevas. Nada de Bitrix24 se toca
-- (lo que ya se marcó allí se quita a mano; Sumied nunca borra nada en Bitrix24).
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-bitrix-suspension-despertar') then
      perform cron.unschedule('conta-bitrix-suspension-despertar');
    end if;
  end if;
end $$;
drop function if exists public.conta_bitrix_suspension_despertar();
drop function if exists public.conta_bitrix_suspension_ajuste_poner(uuid, boolean, boolean, text);
drop function if exists public.conta_bitrix_suspension_resolver(uuid, text, text, text, text, text, text);
-- (la primera versión, de seis parámetros, llegó a staging de verdad antes de la revisión: también fuera)
drop function if exists public.conta_bitrix_suspension_resolver(uuid, text, text, text, text, text);
drop function if exists public.conta_bitrix_suspension_pendientes(integer);
drop function if exists public._conta_bitrix_suspension_encolar();
drop table if exists public.conta_bitrix_suspension_cola;
drop table if exists public.conta_bitrix_suspension_ajuste;
