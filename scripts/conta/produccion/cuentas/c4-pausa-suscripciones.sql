-- scripts/conta/produccion/cuentas/c4-pausa-suscripciones.sql
--
-- C4 · Pausar las suscripciones de GoCardless (2100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2100 no cambia filas que existan: dos tablas nuevas y seis funciones nuevas. Se mide que las suscripciones de
-- GoCardless (y las activas) y las conexiones no se mueven: por cuenta (regla 9; también las que tienen cero).
-- quieta: la copia de las suscripciones solo la rehace la lectura de GoCardless de la noche (o «Leer ahora»), nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · suscripciones de GoCardless' as clave, count(s.gc_id)::text as valor
  from public.accounts c
  left join public.conta_gc_suscripcion s on s.account_id = c.id
 group by c.id
union all
-- quieta: el estado de una suscripción en la copia solo lo cambia la lectura de GoCardless, nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · suscripciones activas de GoCardless', count(s.gc_id)::text
  from public.accounts c
  left join public.conta_gc_suscripcion s on s.account_id = c.id and s.estado = 'active'
 group by c.id
union all
-- quieta: una conexión de GoCardless solo la crea una persona al conectar, nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · conexiones de GoCardless', count(g.company_id)::text
  from public.accounts c
  left join public.conta_cobro_gocardless g on g.account_id = c.id and g.created_at < timestamptz '2026-12-16 21:00:00+01'
 group by c.id
 order by 1;
