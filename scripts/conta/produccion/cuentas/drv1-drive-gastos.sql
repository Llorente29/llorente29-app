-- scripts/conta/produccion/cuentas/drv1-drive-gastos.sql
--
-- DRV1 · La carpeta de Drive (1630) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1630 no cambia filas: añade tablas, funciones y un reloj. Se mide que la
-- bandeja y las recibidas no se mueven: por cuenta (regla 9; también las que tienen cero), con corte fijo: lo de antes
-- del 17/12/2026 a las 17:00 de Madrid.
select 'cuenta ' || c.id || ' · llegadas a la bandeja' as clave, count(d.id)::text as valor
  from public.accounts c
  left join public.document_inbox d on d.account_id = c.id and d.created_at < timestamptz '2026-12-17 17:00:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · facturas recibidas', count(s.id)::text
  from public.accounts c
  left join public.supplier_invoice s on s.account_id = c.id and s.created_at < timestamptz '2026-12-17 17:00:00+01'
 group by c.id
 order by 1;
