-- scripts/conta/produccion/cuentas/r24a-recibo-mes.sql
--
-- R24 · paso 1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La tanda añade dos tablas nuevas y las rellena; no toca lo que ya hay. Se cuenta, de TABLA ENTERA (regla 9: así
-- siempre hay una fila, también en staging) y dicho así, de dónde salen los recibos y que no cambia: los cobros de
-- GoCardless y lo cobrado por el banco y con tarjeta, con un corte fijo (antes del 29/11/2026 a las 00:00 de Madrid).
select clave, valor from (
  select 1 o, 'tabla entera · cobros de GoCardless de noviembre de 2026' clave, count(*)::text valor
    from public.conta_gc_cobro g where g.fecha >= date '2026-11-01' and g.fecha < date '2026-12-01'
  union all
  select 2, 'tabla entera · recibos del G05 (conta_recibo)', count(*)::text from public.conta_recibo r where r.updated_at < timestamptz '2026-11-29 00:00:00+01'
) t order by o, clave;
