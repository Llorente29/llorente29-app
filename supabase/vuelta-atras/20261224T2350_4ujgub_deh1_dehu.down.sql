-- DEH1 · vuelta atrás. Lo recogido se queda en el buzón; se pierde quién había firmado.
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-dehu') then perform cron.unschedule('conta-dehu'); end if;
  end if;
end $$;
drop function if exists public.conta_cyn_dehu_despertar();
drop function if exists public.conta_cyn_dehu_apuntar(uuid, uuid, jsonb, text);
drop function if exists public.conta_cyn_dehu_toca(uuid, integer);
drop function if exists public.conta_cyn_dehu_marcar(uuid, uuid[], text, date);
drop function if exists public.conta_cyn_dehu_encender(uuid, boolean);
drop function if exists public.conta_cyn_dehu_puede(uuid);
drop function if exists public.conta_cyn_dehu_lista(uuid);
drop table if exists public.conta_cyn_dehu;
alter table public.conta_cyn_ajuste drop column if exists dehu_activa;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
