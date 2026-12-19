-- QF2b · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2330 solo añade una tabla de llaves, una función y un cron: no se mueve ninguna fila existente.
-- Se mide, por cuenta (regla 9) y con un corte fijo (19/12/2026 a las 23:00 de Madrid), lo que lee la vuelta en seco: las suscripciones activas de GoCardless.
select 'cuenta ' || s.account_id || ' · suscripciones activas de GoCardless' as clave, count(*)::text as valor
  from public.conta_gc_suscripcion s where s.estado = 'active' and s.leido_at < timestamptz '2026-12-19 23:00:00+01' group by s.account_id order by 1;
