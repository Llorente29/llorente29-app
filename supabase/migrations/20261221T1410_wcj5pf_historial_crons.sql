-- cambia: cron.job · prueba: supabase/staging/sql/20261221_wcj5pf_memoria_base_prueba.sql
--
-- supabase/migrations/20261221T1410_wcj5pf_historial_crons.sql
--
-- wcj5pf (Julio, 21/12, «1 y 2 ok») · Que la base no se vuelva a quedar sin memoria. El 21/12 a las 13:16 (Madrid) la base
-- (Small, 2 GB) llegó a «memory commitment SEVERE» y Julio la reinició a las 13:36. Medido en solo lectura a las 13:50:
--   · cron.job_run_details: 3,2 millones de filas y 1,57 GB (la mitad de la base), desde el 15/05, SIN índice por fecha
--     (solo su clave runid). Lo recorren entero avisos_resolver (_aviso_pasadas_desde, cada 10 min: 120 s y cortado por
--     tiempo 107 de 143 veces en 24 h, y bloquea aviso_problema, por lo que también se cortan los vigías 51, 64 y 43) y los
--     trabajadores de 181/173/178 cuando tienen trabajo. Cada pasada mete 1,5 GB por la memoria de la máquina.
--   · 181 (cada 5 s), 173 y 178 (cada 10 s): 34.000 arranques al día entre los tres, casi todos sin trabajo; con
--     cron.use_background_workers = off, cada arranque es una conexión nueva.
--
-- Lo que hace:
--   1. AÑADE public.cron_historial_purgar(p_lote): borra del historial de pg_cron, por tramos de la clave (runid), las
--      ejecuciones de hace más de 3 días; como mucho p_lote filas por vuelta, sin un borrado gigante de golpe.
--   2. AÑADE dos crons: «historial-crons-purgar» (cada minuto, 50.000 filas por vuelta: los 3,1 millones de hoy en ~1 h) y
--      «historial-crons-compactar» (cada día a las 21:15 UTC = 22:15 Madrid, antes del alta en bloque de las 23:00 UTC):
--      VACUUM FULL del historial para devolver el espacio (con ~120.000 filas tarda un par de segundos; postgres tiene
--      MAINTAIN sobre la tabla, medido).
--   3. CAMBIA EN CALIENTE la frecuencia de tres crons (cron.alter_job, solo el horario, el comando igual):
--      conta-clientes-datos-aplicar 5 s → 15 s y conta-qbo-emitir 10 s → 15 s (trabajan por tandas de 50: una tanda cada
--      15 s); conta-traer-dar 10 s → 30 s (un pedido entero por vuelta: solo tarda hasta 30 s más en empezar). De 34.000 a
--      14.400 arranques al día.
-- No toca filas de ningún cliente: solo el historial de ejecuciones de pg_cron (registro técnico). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T1410_wcj5pf_historial_crons.down.sql

-- 1 · La purga ──────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.cron_historial_purgar(p_lote integer default 50000)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_corte timestamptz := now() - interval '3 days';
  v_min bigint;
  v_n integer;
begin
  -- Barato si no hay nada viejo: la fila más antigua por la clave (runid crece con el tiempo) ya es reciente.
  if exists (select 1 from (select d.start_time from cron.job_run_details d order by d.runid limit 1) x
              where x.start_time >= v_corte) then
    return 0;
  end if;
  -- La primera vieja, por la clave (se para en cuanto la encuentra). Las que nunca arrancaron (sin start_time) se quedan.
  select d.runid into v_min from cron.job_run_details d where d.start_time < v_corte order by d.runid limit 1;
  if v_min is null then return 0; end if;

  delete from cron.job_run_details d
   where d.runid >= v_min and d.runid < v_min + p_lote
     and d.start_time < v_corte;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.cron_historial_purgar(integer) from public, anon, authenticated;
comment on function public.cron_historial_purgar(integer) is
  'wcj5pf (21/12): borra del historial de pg_cron (cron.job_run_details) las ejecuciones de hace más de 3 días, por tramos de runid. La llama el cron historial-crons-purgar.';

-- 2 y 3 · Los crons ─────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  v_n int;
  v_prod boolean := exists (select 1 from public.accounts where id = '51ad1792-6629-4ef7-833a-b57b09a86710');
begin
  if to_regclass('cron.job') is null then
    if v_prod then raise exception 'wcj5pf: no está pg_cron en producción: no se toca.'; end if;
    raise notice 'wcj5pf: sin pg_cron (base local): no se programan crons.';
    return;
  end if;

  select count(*) into v_n from cron.job
   where jobname in ('conta-clientes-datos-aplicar', 'conta-traer-dar', 'conta-qbo-emitir');
  if v_n <> 3 and v_prod then
    raise exception 'wcj5pf: los crons 181/173/178 no son los medidos (% de 3): no se toca.', v_n;
  end if;

  perform cron.alter_job(job_id := j.jobid, schedule := '15 seconds')
     from cron.job j where j.jobname in ('conta-clientes-datos-aplicar', 'conta-qbo-emitir');
  perform cron.alter_job(job_id := j.jobid, schedule := '30 seconds')
     from cron.job j where j.jobname = 'conta-traer-dar';

  perform cron.unschedule(j.jobid) from cron.job j where j.jobname in ('historial-crons-purgar', 'historial-crons-compactar');
  perform cron.schedule('historial-crons-purgar', '* * * * *',
    $c$set statement_timeout = '50s'; set lock_timeout = '10s'; select public.cron_historial_purgar(50000)$c$);
  perform cron.schedule('historial-crons-compactar', '15 21 * * *',
    $c$vacuum full cron.job_run_details$c$);
end $$;
