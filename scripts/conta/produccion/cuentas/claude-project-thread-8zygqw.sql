-- TAV1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2310 solo añade tablas (vacías), funciones y un cron: no se mueve ninguna fila.
-- Se mide, por cuenta (regla 9), el trabajo que va a leer el ciclo de avisos: tareas abiertas con fecha y pasos de lista abiertos con fecha.
select 'cuenta ' || t.account_id || ' · tareas abiertas con fecha' as clave, count(*)::text as valor
  from public.conta_crm_tarea t where t.hecha_at is null and t.archivado_at is null and t.vence_at is not null and t.created_at < timestamptz '2026-12-19 23:30:00+01' group by t.account_id order by 1;
