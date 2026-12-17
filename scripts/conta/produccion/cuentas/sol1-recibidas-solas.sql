-- scripts/conta/produccion/cuentas/sol1-recibidas-solas.sql
--
-- SOL1 · Guardar solas las recibidas seguras de un autónomo (2130) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- Por cuenta (regla 9; también las que tienen cero), con corte fijo: lo de antes del 17/12/2026 a las 21:30 de Madrid. La 2130 no enciende ninguna empresa y no toca filas: las tres cifras
-- tienen que salir IGUALES antes y después (interruptores encendidos, recibidas guardadas en libros, filas de «apuntadas solas»).
select 'cuenta ' || c.id || ' · empresas con «Apuntar solo» encendido' as clave, count(ps.company_id)::text as valor
  from public.accounts c left join public.company_purchase_setting ps on ps.account_id = c.id and ps.post_safe_invoices and ps.updated_at < timestamptz '2026-12-17 21:30:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · recibidas guardadas en los libros', count(g.id)::text
  from public.accounts c left join public.conta_estimacion_grupo g on g.account_id = c.id and g.documento = 'recibida' and g.cambiado_en < timestamptz '2026-12-17 21:30:00+01'
 group by c.id
union all
select 'cuenta ' || c.id || ' · filas de «apuntadas solas» (apuntada / regla estimacion)', count(a.invoice_id)::text
  from public.accounts c left join public.supplier_invoice_auto a on a.account_id = c.id and a.estado = 'apuntada' and a.at < timestamptz '2026-12-17 21:30:00+01'
 group by c.id
 order by 1;
