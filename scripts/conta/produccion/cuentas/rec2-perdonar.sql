-- scripts/conta/produccion/cuentas/rec2-perdonar.sql
--
-- REC2 · Perdonar el recargo por devolución · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 20261218T0830 añade una tabla vacía (conta_recargo_perdonado) y funciones, y cambia cinco con respaldo. Nadie tiene nada perdonado al
-- aplicarse: se mide que los recibos con su recargo, los ajustes del recobro, los avisos y las notas de cargo no se mueven. Por cuenta
-- (regla 9; también las que tienen cero).
-- quieta: el recargo de los recibos ya hechos.
select 'cuenta ' || c.id || ' · recargo de los recibos (cent)' as clave, coalesce(sum(r.recargo_cent), 0)::text as valor
  from public.accounts c
  left join public.conta_recibo_control r on r.account_id = c.id
 group by c.id
union all
-- quieta: los ajustes del recobro de cada cuenta.
select 'cuenta ' || c.id || ' · ajustes del recobro', count(a.company_id)::text
  from public.accounts c
  left join public.conta_recobro_ajuste a on a.account_id = c.id
 group by c.id
union all
-- quieta: los avisos de impagado, hasta antes de la tanda.
select 'cuenta ' || c.id || ' · avisos de impagado', count(a.id)::text
  from public.accounts c
  left join public.conta_recobro_aviso a on a.account_id = c.id and a.creado_at < timestamptz '2026-12-18 11:00:00+01'
 group by c.id
union all
-- quieta: las notas de cargo (recibos), que solo crea «Preparar el cobro».
select 'cuenta ' || c.id || ' · notas de cargo (recibos)', count(r.id)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id
 group by c.id
 order by 1;
