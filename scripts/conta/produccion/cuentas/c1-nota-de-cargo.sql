-- scripts/conta/produccion/cuentas/c1-nota-de-cargo.sql
--
-- C1 · La nota de cargo numerada (1530) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1530 no cambia filas: añade columnas que admiten nulos a conta_recibo y cambia tres funciones. Se mide que los recibos
-- del cobro no se mueven: por cuenta (regla 9; también las que tienen cero), con corte fijo: lo preparado antes del
-- 16/12/2026 a las 15:30 de Madrid.
-- quieta: las cuentas solo se crean al dar de alta un cliente de Sumied, nunca a mitad de un ensayo.
select 'cuenta ' || c.id || ' · recibos del cobro' as clave, count(r.id)::text as valor
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.preparado_at < timestamptz '2026-12-16 15:30:00+01'
 group by c.id
union all
-- quieta: el importe de un recibo preparado solo lo cambia «Preparar el cobro», que nadie lanza a mitad de un ensayo.
select 'cuenta ' || c.id || ' · céntimos de los recibos', coalesce(sum(r.total_cent), 0)::text
  from public.accounts c
  left join public.conta_recibo r on r.account_id = c.id and r.preparado_at < timestamptz '2026-12-16 15:30:00+01'
 group by c.id
 order by 1;
