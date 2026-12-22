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
  -- quieta: lo mismo; por causa pasajera, fallos (o impar) y pendientes (o par)
  select 9999999, 60 + c.o * 2 + e.x, e.estado || ' · ' || c.causa, (select count(*) from public.conta_alta_bloque_item i where i.estado = e.estado and i.causa = c.causa)::text
    from (values (0, 'erp10_tarde'), (1, 'erp10_5xx'), (2, 'erp10_claves'), (3, 'erp10_repetidas'), (4, 'erp10_no_existe'), (5, 'cortada'), (6, 'base_caida')) c(o, causa)
    cross join (values (0, 'pendiente'), (1, 'fallo')) e(x, estado)
  union all
  -- quieta: entre el antes y el después de un ensayo pasan segundos; si la subida está en marcha puede moverse alguno
  select 99999999, x.o, x.que, x.v::text from (
    select 1, 'lotes en marcha', (select count(*) from public.conta_alta_bloque where estado in ('esperando', 'en_marcha'))
    union all select 2, 'lotes frenados', (select count(*) from public.conta_alta_bloque where estado = 'frenado')
    union all select 3, 'fallos con empresa ya creada', (select count(*) from public.conta_alta_bloque_item where estado = 'fallo' and company_id is not null)
    union all select 4, 'fallos · menos movimientos', (select coalesce(min(movimientos), -1) from public.conta_alta_bloque_item where estado = 'fallo')
    union all select 5, 'fallos · más movimientos', (select coalesce(max(movimientos), -1) from public.conta_alta_bloque_item where estado = 'fallo')
    union all select 6, 'por subir · menos movimientos', (select coalesce(min(movimientos), -1) from public.conta_alta_bloque_item where estado in ('pendiente', 'en_curso'))
    union all select 7, 'subidos · más movimientos', (select coalesce(max(movimientos), -1) from public.conta_alta_bloque_item where estado = 'en_prueba')
    union all select 8, 'semáforo · autónomos', (select count(*) from public.conta_semaforo_autonomo where quitado_en is null)
    union all select 9, 'semáforo · de tipo 1, sin error de lectura y nunca en un lote', (select count(*) from public.conta_semaforo_autonomo s where s.quitado_en is null and s.tipo_contabilidad = 1
      and s.error is null and not exists (select 1 from public.conta_alta_bloque_item i where i.account_id = s.account_id and i.codigo = s.codigo))
    union all select 10, 'de esos, sin empresa en Sumied', (select count(*) from public.conta_semaforo_autonomo s where s.quitado_en is null and s.tipo_contabilidad = 1
      and s.error is null and not exists (select 1 from public.conta_alta_bloque_item i where i.account_id = s.account_id and i.codigo = s.codigo)
      and public._conta_alta_bloque_empresa_de(s.account_id, s.codigo) is null)
    union all select 11, 'semáforo · los demás, nunca en un lote', (select count(*) from public.conta_semaforo_autonomo s where s.quitado_en is null and (s.tipo_contabilidad is distinct from 1 or s.error is not null)
      and not exists (select 1 from public.conta_alta_bloque_item i where i.account_id = s.account_id and i.codigo = s.codigo))
    union all select 12, 'minutos desde el último movimiento', (select floor(extract(epoch from now() - max(actualizado_en)) / 60)::bigint from public.conta_alta_bloque_item)
  ) x(o, que, v)
) t order by n, o;
