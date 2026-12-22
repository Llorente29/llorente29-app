-- supabase/vuelta-atras/20261222T2330_fi09qz_esp6_traida_sola.down.sql
-- ESP6 · La vuelta atrás: fuera los dos crons, las dos funciones del botón desde su respaldo, y fuera las funciones y las tablas nuevas (solo llevan
-- cómo iba la traída sola). Lo que ya entró en Sumied se queda: es de ERP10.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-traer-sola') then perform cron.unschedule('conta-erp10-traer-sola'); end if;
    if exists (select 1 from cron.job where jobname = 'conta-erp10-traer-sola-avisar') then perform cron.unschedule('conta-erp10-traer-sola-avisar'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_traer_lo_nuevo_conocidos(uuid, date, date)', '20261222T2330_fi09qz_esp6_traida_sola');
select public._restaurar_funcion('public.conta_traer_lo_nuevo(uuid, date, date, jsonb, text)', '20261222T2330_fi09qz_esp6_traida_sola');
drop function if exists public.conta_erp10_traida_sola_despertar();
drop function if exists public.conta_erp10_traida_sola_avisar();
drop function if exists public.conta_erp10_traida_sola_poner(uuid, boolean, text);
drop function if exists public.conta_erp10_traida_sola_ver(uuid);
drop function if exists public.conta_erp10_traida_sola_acabar(uuid, text);
drop function if exists public.conta_erp10_traida_sola_mes_cerrar(uuid, date, integer, text[]);
drop function if exists public.conta_erp10_traida_sola_meter(uuid, text, jsonb, jsonb, text[]);
drop function if exists public.conta_erp10_traida_sola_vistos(uuid, jsonb, integer);
drop function if exists public.conta_erp10_traida_sola_reservar(uuid);
drop function if exists public._conta_traida_sola_casar(uuid, uuid);
drop function if exists public._conta_erp10_traida_sola_apartados(uuid);
drop function if exists public._conta_erp10_traida_sola_esta(uuid, text);
drop function if exists public._conta_erp10_traida_sola_vivas();
drop function if exists public._conta_erp10_parecido(uuid, jsonb, jsonb, text[]);
drop function if exists public._conta_traer_lo_nuevo(uuid, date, date, jsonb, text, boolean);
drop function if exists public._conta_traer_lo_nuevo_conocidos(uuid, date, date);
drop table if exists public.conta_erp10_traida_sola_doc;
drop table if exists public.conta_erp10_traida_sola_mes;
drop table if exists public.conta_erp10_traida_sola;
