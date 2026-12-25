-- supabase/vuelta-atras/20261225T1230_ohtu1m_espj_tarea_espejo.down.sql
-- sin prueba con datos: con datos se niega (la guarda de abajo); sin ellos la ensaya la tanda, que la pasa entera en cada ensayo.
-- Vuelta atrás de ESPJ. Se niega si ya hay alguna tarea con la copia puesta: se perderían las parejas y, al volver a ponerla, saldría todo repetido.
do $$ begin
  if to_regclass('public.conta_crm_tarea_espejo') is not null then
    if exists (select 1 from public.conta_crm_tarea_espejo) then raise exception 'ESPJ vuelta atrás: hay tareas con la copia puesta. Se paran desde su ficha; quitar esto, a mano.'; end if;
  end if;
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-tarea-espejo') then perform cron.unschedule('conta-crm-tarea-espejo'); end if;
  end if;
end $$;
drop function if exists public.conta_crm_tarea_espejo_despertar();
drop function if exists public.conta_crm_tarea_espejo_poner(uuid, boolean);
drop function if exists public.conta_crm_tarea_espejo_ver(uuid);
drop function if exists public.conta_crm_tarea_espejo_aplicar(uuid, jsonb);
drop function if exists public.conta_crm_tarea_espejo_leer(uuid);
drop function if exists public.conta_crm_tarea_espejo_tomar(integer);
drop function if exists public.conta_crm_tarea_espejo_crear(uuid, text[]);
drop function if exists public._conta_crm_tarea_espejo_toca(public.conta_crm_tarea_espejo);
drop table if exists public.conta_crm_tarea_espejo_par;
drop table if exists public.conta_crm_tarea_espejo;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
