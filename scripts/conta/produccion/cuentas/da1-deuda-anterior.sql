-- scripts/conta/produccion/cuentas/da1-deuda-anterior.sql
--
-- DA1 · Deuda anterior (1720) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1720 no cambia filas: añade una tabla vacía y cuatro funciones, y cambia dos con la misma firma. Se mide que los
-- recibos de noviembre y lo cobrado por otra vía no se mueven: por cuenta (regla 9; también las que tienen cero, para que
-- siempre haya medida), con corte fijo: recibos de noviembre de 2026 y lo apuntado antes del 16/12/2026 a las 00:00 de Madrid.
select 'cuenta ' || c.id || ' · recibos de noviembre' as clave,
       -- quieta: noviembre ya no se rehace (la lista y lo que rehacen K14, la otra vía y la noche empiezan en diciembre).
       count(r.id)::text || ' · ' || coalesce(sum(r.devuelto_cent), 0)::text as valor
  from public.accounts c
  left join public.conta_recibo_control r on r.account_id = c.id and r.mes = '2026-11'
 group by c.id
union all
select 'cuenta ' || c.id || ' · cobrado por otra vía', count(o.gc_id)::text
  from public.accounts c
  left join public.conta_gc_cobro_otra_via o on o.account_id = c.id and o.cuando < timestamptz '2026-12-16 00:00:00+01'
 group by c.id
 order by 1;
