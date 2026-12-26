-- scripts/conta/produccion/cuentas/claude-project-thread-h0mkl6.sql
--
-- MEM1 · Lo que lee el 303 de estimación. SOLO LEE. Solo recuentos (T11). La tanda no toca datos: antes y después, lo mismo. Con corte de fecha (lo
-- creado antes del 26/12/2026 a las 7:00 de Madrid), para que lo que entra solo cada día no pare el ensayo.
select clave, valor from (
  select 1 o, 'emitidas traídas de ERP10' clave, count(*)::text valor from public.conta_estimacion_emitida where creado_en < timestamptz '2026-12-26 06:00:00+00'
  union all select 2, 'recibidas traídas de ERP10', count(*)::text from public.conta_estimacion_erp10 where tipo = 'recibida' and traida_en < timestamptz '2026-12-26 06:00:00+00'
) t order by o;
