-- supabase/vuelta-atras/20261223T0010_a0ulh1_tla1_traida_libros.down.sql
-- TLA1 · La vuelta atrás: fuera los dos crons, las funciones y las tablas nuevas (solo llevan cómo iba la traída sola). Lo que ya entró en Sumied se
-- queda: es de ERP10. No hay ninguna función que devolver a como estaba.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-traer-libros') then perform cron.unschedule('conta-erp10-traer-libros'); end if;
    if exists (select 1 from cron.job where jobname = 'conta-erp10-traer-libros-avisar') then perform cron.unschedule('conta-erp10-traer-libros-avisar'); end if;
  end if;
end $$;
drop function if exists public.conta_erp10_traida_libros_despertar();
drop function if exists public.conta_erp10_traida_libros_avisar();
drop function if exists public.conta_erp10_traida_libros_poner(uuid, text, text);
drop function if exists public.conta_erp10_traida_libros_descartar(uuid, text, text);
drop function if exists public.conta_erp10_traida_libros_ver(uuid);
drop function if exists public.conta_erp10_traida_libros_acabar(uuid, text, text[], text[], jsonb, boolean, jsonb);
drop function if exists public.conta_erp10_traida_libros_meter(uuid, text, jsonb, jsonb, text[]);
drop function if exists public.conta_erp10_traida_libros_vistos(uuid, jsonb, integer);
drop function if exists public.conta_erp10_traida_libros_faltan(uuid, text[]);
drop function if exists public.conta_erp10_traida_libros_reservar();
drop function if exists public._conta_traida_libros_parecido(uuid, text, jsonb, text[], uuid);
drop function if exists public._conta_traida_libros_mal_casado(uuid, text, date, uuid);
drop function if exists public._conta_traida_libros_claves(uuid, uuid);
drop function if exists public._conta_traida_libros_desde();
drop function if exists public._conta_traida_libros_presentado(uuid, date, date);
drop function if exists public._conta_traida_libros_esta(uuid, text);
drop function if exists public._conta_traida_libros_toca();
drop function if exists public._conta_traida_libros_vivas();
drop table if exists public.conta_erp10_traida_libros_doc;
drop table if exists public.conta_erp10_traida_libros;
drop table if exists public.conta_erp10_traida_libros_cuenta;
