-- TE3b · Trabajos extra · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Corte fijo: 20/12/2026 a las 12:30 de Madrid.
-- La tanda añade cuatro funciones solo del servidor y cambia en caliente una línea de la vigilancia de cuotas (CUO3). No mueve ninguna fila.
select clave, valor from (
  select 1 o, 'notas extra (todas las cuentas)' clave, count(*)::text valor from public.conta_extra_nota where created_at < timestamptz '2026-12-20 12:30:00+01'
  union all
  select 2, 'notas extra con cargo en GoCardless', count(*)::text from public.conta_extra_nota where gc_cobro_id is not null and created_at < timestamptz '2026-12-20 12:30:00+01'
  union all
  select 3, 'cobros de GoCardless (conta_gc_cobro)', count(*)::text from public.conta_gc_cobro where fecha < date '2026-12-21'
) x order by o, clave;
