-- scripts/conta/produccion/cuentas/fp2h-avisos-solos.sql
--
-- FP2h · Avisos automáticos (2010) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2010 no cambia filas: añade columnas que admiten nulos, una tabla, funciones y un reloj. Se mide que los ajustes de
-- recobro y los avisos no se mueven: por cuenta (regla 9; también las que tienen cero), con corte fijo: lo de antes del
-- 14/12/2026 a las 20:00 de Madrid.
select 'cuenta ' || c.id || ' · ajustes de recobro' as clave, count(a.company_id)::text as valor
  from public.accounts c
  left join public.conta_recobro_ajuste a on a.account_id = c.id and a.cambiado_at < timestamptz '2026-12-14 20:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · avisos de impagado', count(v.id)::text
  from public.accounts c
  left join public.conta_recobro_aviso v on v.account_id = c.id and v.creado_at < timestamptz '2026-12-14 20:00:00+01'
 group by c.id
 order by 1;
