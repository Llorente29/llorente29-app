-- scripts/conta/produccion/cuentas/claude-project-thread-ca48ee-medidas.sql
--
-- PRUEBA DE DÍA DEL ALTA EN BLOQUE · LO MEDIDO (1400 y 1530). SOLO LEE. Solo números: el registro los enseña por su posición.
--   1 parada (0/1) · 2 motivo (0 ninguno, 1 sin vara, 2 lento, 3 conexiones, 4 cierres, 5 ERP10 o la base)
--   al final, por autónomo: siete estados y, por cada causa, saltados y fallos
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
    from (values (1, 'pendiente'), (2, 'en_curso'), (3, 'en_prueba'), (4, 'saltado'), (5, 'fallo'), (6, 'en_salida'), (7, 'anulado')) e(o, estado)
  union all
  -- quieta: lo mismo; saltados (o par) y fallos (o impar) por causa, de un catálogo cerrado
  select 9999999, 10 + c.o * 2 + e.x, e.estado || ' · ' || c.patron,
         (select count(*) from public.conta_alta_bloque_item i where i.estado = e.estado and coalesce(i.causa, '-') ~ ('^(' || c.patron || ')$'))::text
    from (values (0, 'ya_en_sumied'), (1, 'nif_en_cuenta'), (2, 'modulos'), (3, 'territorio'), (4, 'modalidad_600k'), (5, 'cambio_desde_ok'), (6, 'propuesta_tipo_contabilidad'),
      (7, 'propuesta_sin_cif'), (8, 'propuesta_sin_nombre'), (9, 'propuesta_nif_distinto'), (10, 'propuesta_sin_actividad'), (11, 'propuesta_tipo_actividad'), (12, 'propuesta_iae'),
      (13, 'propuesta_otro'), (14, 'erp10_.*|cortada|base_caida'), (15, 'alta_.*'), (16, 'traer_.*'), (17, '-')) c(o, patron)
    cross join (values (0, 'saltado'), (1, 'fallo')) e(x, estado)
  union all
  -- quieta: lo mismo; por causa pasajera, fallos (o impar) y pendientes (o par); y el estado de los lotes
  select 9999999, 60 + c.o * 2 + e.x, e.estado || ' · ' || c.causa, (select count(*) from public.conta_alta_bloque_item i where i.estado = e.estado and i.causa = c.causa)::text
    from (values (0, 'erp10_tarde'), (1, 'erp10_5xx'), (2, 'erp10_claves'), (3, 'erp10_repetidas'), (4, 'erp10_no_existe'), (5, 'cortada'), (6, 'base_caida')) c(o, causa)
    cross join (values (0, 'pendiente'), (1, 'fallo')) e(x, estado)
  union all
  select 9999999, 80 + e.o, 'lotes · ' || e.estado, (select count(*) from public.conta_alta_bloque b where b.estado = e.estado)::text
    from (values (1, 'esperando'), (2, 'en_marcha'), (3, 'frenado'), (4, 'acabado'), (5, 'anulado')) e(o, estado)
  union all
  select 9999999, 90, 'pendientes que esperan a su reintento', (select count(*) from public.conta_alta_bloque_item i where i.estado = 'pendiente' and i.siguiente_intento > now())::text
  union all
  select 9999999, 91, 'minutos desde el último movimiento', (select floor(extract(epoch from now() - max(i.actualizado_en)) / 60) from public.conta_alta_bloque_item i)::int::text
) t order by n, o;
