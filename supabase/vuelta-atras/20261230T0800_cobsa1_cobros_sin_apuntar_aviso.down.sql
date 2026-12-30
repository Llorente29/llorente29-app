-- supabase/vuelta-atras/20261230T0800_cobsa1_cobros_sin_apuntar_aviso.down.sql
do $$ begin
  if to_regclass('cron.job') is not null and exists (select 1 from cron.job where jobname = 'conta-gc-cobros-sin-apuntar') then perform cron.unschedule('conta-gc-cobros-sin-apuntar'); end if;
end $$;
drop function if exists public.conta_gc_cobros_sin_apuntar_avisar(date);
drop table if exists public.conta_gc_cobro_aviso;
