-- wcj5pf · Compactar el historial de pg_cron cada semana · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
select clave, valor from (
  select 1 o, 'horario de historial-crons-compactar' clave, coalesce((select schedule from cron.job where jobname = 'historial-crons-compactar'), 'no está') valor
  union all
  select 2, 'crons activos', count(*)::text from cron.job where active
) x order by o, clave;
