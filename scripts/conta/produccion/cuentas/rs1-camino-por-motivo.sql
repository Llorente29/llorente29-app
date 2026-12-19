-- scripts/conta/produccion/cuentas/rs1-camino-por-motivo.sql
--
-- RS1 · Camino por motivo de la devolución (20261219T1130) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1130 añade una columna nula y funciones nuevas y cambia dos funciones con respaldo: no se mueve ningún ajuste, aviso ni recibo.
-- Por cuenta (regla 9; también las que tienen cero).
-- quieta: el ajuste del recobro solo lo cambia un administrador; la 1130 no escribe ninguna fila.
select 'cuenta ' || c.id || ' · ajustes del recobro' as clave, count(a.company_id)::text as valor
  from public.accounts c
  left join public.conta_recobro_ajuste a on a.account_id = c.id
 group by c.id
union all
-- quieta: los avisos de impagado, hasta antes de la tanda.
select 'cuenta ' || c.id || ' · avisos de impagado', count(a.id)::text
  from public.accounts c
  left join public.conta_recobro_aviso a on a.account_id = c.id and a.creado_at < timestamptz '2026-12-19 12:00:00+01'
 group by c.id
union all
-- quieta: solo los recibos devueltos antes de hoy; la tanda no los toca.
select 'cuenta ' || c.id || ' · recibos en recobro (cent)', coalesce(sum(r.devuelto_cent), 0)::text
  from public.accounts c
  left join public.conta_recibo_control r on r.account_id = c.id and r.devuelto_el < date '2026-12-19'
 group by c.id
 order by 1;
