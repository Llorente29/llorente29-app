-- supabase/vuelta-atras/20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera.down.sql
-- REC2 · quita el reloj, la tabla y las funciones nuevas, y deja _conta_recorrido_docs y conta_recorrido_leer como en REC1. Se pierde solo a quién se había filtrado.
set local lock_timeout = '5s';
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-recorrido-aviso') then perform cron.unschedule('conta-recorrido-aviso'); end if;
  end if;
end $$;
drop function if exists public._conta_recorrido_avisar();
drop function if exists public._conta_recorrido_aviso(uuid);
drop function if exists public.conta_recorrido_filtrar(uuid, uuid, boolean, text);
select public._restaurar_funcion('public._conta_recorrido_docs(uuid)', '20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera');
select public._restaurar_funcion('public.conta_recorrido_leer(uuid)', '20270102T1300_3lkfl1_rec2_aviso_de_los_que_se_quedan_fuera');
drop function if exists public._conta_recorrido_obligados(uuid);
drop table if exists public.conta_recorrido_filtrado;
