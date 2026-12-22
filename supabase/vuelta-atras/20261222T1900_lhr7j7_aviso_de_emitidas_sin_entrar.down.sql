-- supabase/vuelta-atras/20261222T1900_lhr7j7_aviso_de_emitidas_sin_entrar.down.sql
-- ESP4 · vuelta atrás de la 1900: fuera el cron, las cuatro funciones y la tabla de avisos; conta_erp10_despertar, desde su respaldo.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-sin-entrar') then perform cron.unschedule('conta-erp10-sin-entrar'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_erp10_despertar()', '20261222T1900_lhr7j7_aviso_de_emitidas_sin_entrar');
drop function if exists public.conta_erp10_pdf_pendientes(integer);
drop function if exists public.conta_erp10_facturas_al_emitir_poner(uuid, boolean, text);
drop function if exists public.conta_erp10_sin_entrar_avisar();
drop table if exists public.conta_erp10_sin_entrar_aviso;
drop function if exists public._conta_erp10_emitidas_sin_entrar(interval);
