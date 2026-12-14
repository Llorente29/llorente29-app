-- supabase/vuelta-atras/20261214T1606_crm21_chat2_comun.down.sql
--
-- CRM21 · Vuelta atrás de la 1606: fuera el reloj «conta-crm-chat» y _conta_crm_comentario_despues como estaba (del
-- respaldo que guardó la 1606, byte a byte). Después va la de la 1605.
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-crm-chat') then perform cron.unschedule('conta-crm-chat'); end if;
  end if;
end $$;
select public._restaurar_funcion('public._conta_crm_comentario_despues()', '20261214T1606_crm21_chat2_comun');
