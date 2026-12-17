-- scripts/conta/produccion/cuentas/c5b-cuadre-del-cobro.sql
--
-- C5b · El cuadre del cobro (0030) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0030 no cambia filas que existan: una tabla que nace vacía y una función que solo lee. Se mide que los recibos, los
-- cargos y los abonos de GoCardless no se mueven: por cuenta (regla 9; también las que tienen cero).
-- quieta: un recibo solo lo crea «Preparar el cobro» (lo pulsa una persona), nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · recibos (notas de cargo)' as clave, count(r.id)::text as valor
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id
 group by c.id
union all
-- quieta: los abonos solo los escribe la lectura de GoCardless; se cuentan los leídos antes de la tanda.
select 'cuenta ' || c.id || ' · abonos de GoCardless', count(o.gc_id)::text
  from public.accounts c
  left join public.conta_gc_payout o on o.account_id = c.id and o.leido_at < timestamptz '2026-12-17 00:30:00+01'
 group by c.id
union all
-- quieta: los cargos solo los escribe la lectura de GoCardless; se cuentan los leídos antes de la tanda.
select 'cuenta ' || c.id || ' · cargos de GoCardless', count(k.gc_id)::text
  from public.accounts c
  left join public.conta_gc_cobro k on k.account_id = c.id and k.leido_at < timestamptz '2026-12-17 00:30:00+01'
 group by c.id
 order by 1;
