-- supabase/vuelta-atras/20261212T1749_f3e_clientes_erp10_cada_noche.down.sql
-- F3e · La vuelta atrás: se quita el trabajo de cada noche y su función. La copia de clientes leída se queda como está.
do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from cron.job where jobname = 'conta-cegid-clientes-noche') then
    perform cron.unschedule('conta-cegid-clientes-noche');
  end if;
end $$;
drop function if exists public.conta_cegid_clientes_despertar();
