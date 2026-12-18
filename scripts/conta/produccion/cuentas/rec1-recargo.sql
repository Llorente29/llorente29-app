-- scripts/conta/produccion/cuentas/rec1-recargo.sql
--
-- REC1 · El recargo por devolución configurable (1) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 20261218T0700 no cambia filas que existan: añade una columna con nulo, funciones nuevas y cambia tres con respaldo. Ninguna empresa
-- tiene recargo puesto al aplicarse, así que todas siguen en 2,00 €: se mide que los ajustes del recobro, los recibos con su recargo, los
-- avisos y las líneas de los cobros del banco no se mueven. Por cuenta (regla 9; también las que tienen cero).
-- quieta: los ajustes del recobro de cada cuenta; ninguno trae recargo propio.
select 'cuenta ' || c.id || ' · ajustes del recobro' as clave, count(a.company_id)::text as valor
  from public.accounts c
  left join public.conta_recobro_ajuste a on a.account_id = c.id
 group by c.id
union all
-- quieta: el recargo de los recibos ya hechos (se escribe al rehacer la lista; con el de serie no cambia ni un céntimo).
select 'cuenta ' || c.id || ' · recargo de los recibos (cent)', coalesce(sum(r.recargo_cent), 0)::text
  from public.accounts c
  left join public.conta_recibo_control r on r.account_id = c.id
 group by c.id
union all
-- quieta: los avisos de impagado, hasta antes de la tanda.
select 'cuenta ' || c.id || ' · avisos de impagado', count(a.id)::text
  from public.accounts c
  left join public.conta_recobro_aviso a on a.account_id = c.id and a.creado_at < timestamptz '2026-12-18 09:00:00+01'
 group by c.id
union all
-- quieta: las notas de cargo (recibos), que solo crea «Preparar el cobro».
select 'cuenta ' || c.id || ' · notas de cargo (recibos)', count(r.id)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id
 group by c.id
 order by 1;
