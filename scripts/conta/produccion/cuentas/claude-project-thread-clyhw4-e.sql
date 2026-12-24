-- scripts/conta/produccion/cuentas/claude-project-thread-clyhw4-e.sql
--
-- MIG1g · Por qué no se buscan las carpetas: el reloj, sus respuestas y lo que tarda la consulta. SOLO LEE. Solo números (T11), siempre las mismas filas.
-- quieta: se mira una vez, en un ensayo.
with a as materialized (select clock_timestamp() t),
b as materialized (select count(*) n from a, public.conta_drive_por_buscar(10)),
c as materialized (select clock_timestamp() t, n from b),
j as materialized (select d.* from cron.job_run_details d join cron.job x on x.jobid = d.jobid where x.jobname = 'conta-drive-gastos' and d.start_time > now() - interval '6 hours'),
v(o, clave, valor) as (values
  (1, 'vueltas del reloj, 6 h', (select count(*) from j)), (2, 'de ellas, bien', (select count(*) from j where status = 'succeeded')),
  (3, 'ms que tarda en dar 10', (select round(extract(epoch from c.t - a.t) * 1000)::bigint from a, c)), (4, 'las que da', (select n from c)),
  (5, 'minutos desde la última pasada', (select round(extract(epoch from now() - max(ultima_pasada_at)) / 60)::bigint from public.conta_drive_carpeta where automatica)),
  (6, 'pasadas en 6 h', (select count(*) from public.conta_drive_pasada where empezada_at > now() - interval '6 hours')),
  (7, 'de ellas, sin acabar', (select count(*) from public.conta_drive_pasada where empezada_at > now() - interval '6 hours' and acabada_at is null)),
  (8, 'minutos desde que se miró el lote', (select coalesce(round(extract(epoch from now() - max(mirado_at)) / 60), -1)::bigint from public.conta_drive_lote)),
  (9, 'minutos desde que se mandó', (select coalesce(round(extract(epoch from now() - min(mandado_at)) / 60), -1)::bigint from public.conta_drive_lote)),
  (10, 'empresas miradas en 9 h', (select count(*) from public.conta_cliente_a_punto where drive_mirado_en > now() - interval '9 hours')),
  (11, 'despachos con tope', (select count(*) from public.conta_drive_conexion where leer_solo is not null)),
  (12, 'despachos conectados', (select count(*) from public.conta_drive_conexion where estado = 'conectada' and carpeta_madre_id is not null)),
  (13, 'fichas con nombre', (select count(*) from public.party where archived_at is null)),
  (14, 'respuestas 5xx o sin respuesta, 6 h', (select count(*) from net._http_response where created > now() - interval '6 hours' and (status_code >= 500 or status_code is null))),
  (15, 'respuestas de Drive con fallo al buscar', (select count(*) from net._http_response where created > now() - interval '6 hours' and content like '%"buscadas":{"fallo"%')),
  (16, 'respuestas de Drive', (select count(*) from net._http_response where created > now() - interval '6 hours' and content like '%"buscadas"%')))
select clave, coalesce(valor, -1) from v order by o;
