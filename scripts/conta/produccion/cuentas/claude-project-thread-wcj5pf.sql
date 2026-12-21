-- wcj5pf · Que la base no se quede sin memoria · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda arregla dos funciones (vigía de conexiones y salida a ERP10), añade la purga del historial de pg_cron y cambia la
-- frecuencia de tres crons. No mueve filas de ningún cliente; el historial de pg_cron lo purga después el cron, no la tanda.
select clave, valor from (
  -- El historial de pg_cron (cron.job_run_details) no se cuenta: pg_cron lo escribe cada pocos segundos y nunca da lo mismo dos veces.
  select 2 o, 'crons activos' clave, count(*)::text valor from cron.job where active
  union all
  select 3, 'frecuencias 181/173/178', string_agg(jobname || '=' || schedule, ', ' order by jobname) from cron.job
   where jobname in ('conta-clientes-datos-aplicar', 'conta-traer-dar', 'conta-qbo-emitir')
  union all
  select 4, 'crons del historial', coalesce(string_agg(jobname || '=' || schedule, ', ' order by jobname), 'ninguno') from cron.job
   where jobname in ('historial-crons-purgar', 'historial-crons-compactar')
) x order by o, clave;
