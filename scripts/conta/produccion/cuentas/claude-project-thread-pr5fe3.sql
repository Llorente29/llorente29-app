-- QF1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2250 solo añade una función y un cron: no se mueve ninguna fila.
-- Se mide, por cuenta (regla 9), lo que lee el control de noche: las suscripciones activas de GoCardless.
select 'cuenta ' || s.account_id || ' · suscripciones activas de GoCardless' as clave, count(*)::text as valor
  from public.conta_gc_suscripcion s where s.estado = 'active' group by s.account_id order by 1;
