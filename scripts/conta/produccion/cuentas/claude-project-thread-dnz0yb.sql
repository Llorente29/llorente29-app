-- scripts/conta/produccion/cuentas/claude-project-thread-dnz0yb.sql
--
-- IND-C2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2130 solo añade una tabla vacía de marcas y funciones: ninguna cuota, suscripción ni ficha debe moverse (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · cuotas' as clave, count(l.id)::text as valor
  from public.accounts c left join public.conta_linea l on l.account_id = c.id
 group by c.id
union all
select 'cuenta ' || c.id || ' · suscripciones de GoCardless', count(s.gc_id)::text
  from public.accounts c left join public.conta_gc_suscripcion s on s.account_id = c.id
 group by c.id
order by 1;
