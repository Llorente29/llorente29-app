-- Vuelta atrás de QF2b: quita el cron, la función y la tabla de llaves (solo hay las dos llaves apagadas).
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from cron.job where jobname = 'conta-qbo-emitir-solo') then
    perform cron.unschedule('conta-qbo-emitir-solo');
  end if;
end $$;
drop function if exists public.conta_qbo_solo_despertar(timestamptz);
drop table if exists public.conta_qbo_solo;
