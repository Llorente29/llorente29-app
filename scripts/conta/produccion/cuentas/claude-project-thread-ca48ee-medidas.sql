-- scripts/conta/produccion/cuentas/claude-project-thread-ca48ee-medidas.sql
--
-- PRUEBA DE DÍA DEL ALTA EN BLOQUE · LO MEDIDO (1400 y 1530). SOLO LEE. Solo números: el registro los enseña por su posición.
--   1 parada (0/1) · 2 motivo (0 ninguno, 1 sin vara, 2 lento, 3 conexiones, 4 cierres, 5 ERP10 o la base)
--   al final, cinco: autónomos pendientes, en curso, en prueba, saltados y con fallo
--   y, por cada medida, seis: hora de Madrid (HHMM), media de los usuarios en microsegundos (-1 sin dato), conexiones, esperando, procesados, fallos.
select clave, valor from (
  -- quieta: una sola fila, que solo cambia si la prueba se para
  select 0 n, 1 o, 'prueba · parada' clave, (parada_en is not null)::int::text valor from public.conta_alta_bloque_prueba_dia
  union all
  -- quieta: una sola fila, que solo cambia si la prueba se para
  select 0, 2, 'prueba · motivo', (case when parada_motivo is null then 0 when parada_motivo like 'sin medida%' then 1 when parada_motivo like 'Sumied%' then 2
           when parada_motivo like 'demasiadas%' then 3 when parada_motivo like 'consultas%' then 4 else 5 end)::text from public.conta_alta_bloque_prueba_dia
  union all
  select m.n::bigint, x.o, 'medida ' || lpad(m.n::text, 2, '0') || ' · ' || x.que, x.v
    from (select row_number() over (order by en)::int n, * from public.conta_alta_bloque_prueba_medida where en < timestamptz '2026-12-24 00:00:00+01') m
    cross join lateral (values (1, 'hora', to_char(m.en at time zone 'Europe/Madrid', 'HH24MI')), (2, 'usuarios', coalesce(round(m.media_ms * 1000)::bigint, -1)::text),
      (3, 'conexiones', m.conexiones::text), (4, 'esperando', m.esperando_cierre::text), (5, 'procesados', m.procesados::text), (6, 'fallos', m.fallos_erp10_o_base::text)) x(o, que, v)
  union all
  -- quieta: entre el antes y el después de un ensayo pasan segundos; si la subida está en marcha puede moverse alguno
  select 9999999, e.o, 'autónomos · ' || e.estado, (select count(*) from public.conta_alta_bloque_item i where i.estado = e.estado)::text
    from (values (1, 'pendiente'), (2, 'en_curso'), (3, 'en_prueba'), (4, 'saltado'), (5, 'fallo')) e(o, estado)
) t order by n, o;
