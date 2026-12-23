-- scripts/conta/produccion/cuentas/esp7-cobros-al-dia.sql
--
-- ESP7 (2350) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, y solo columnas que existen antes de la tanda.
-- La 2350 añade columnas, funciones y dos crons, y cambia cinco funciones: no rellena ni toca filas. Los cobros ya preparados, lo que está en
-- ERP10 y los cobros apuntados en facturas de noviembre no se mueven al aplicarla (por cuenta, regla 9).
select 'cuenta ' || c.id || ' · cobros de banco y tarjeta preparados de noviembre' as clave, count(a.clave) || ' · ' || coalesce(sum(a.importe), 0) as valor
  from public.accounts c left join public.conta_erp10_cobro_asiento a on a.account_id = c.id and a.fecha < date '2026-12-01' and a.entry_id is not null group by c.id
union all
select 'cuenta ' || c.id || ' · asientos de GoCardless de noviembre', count(g.gc_id) || ' · ' || coalesce(sum(g.importe), 0)
  from public.accounts c left join public.conta_gc_asiento g on g.account_id = c.id and g.fecha < date '2026-12-01' and g.entry_id is not null group by c.id
union all
-- quieta: la salida a ERP10 se enciende a mano, empresa a empresa, en Ajustes; y una cuenta nueva es un alta a mano.
select 'cuenta ' || c.id || ' · empresas con la salida a ERP10 encendida', count(z.company_id)::text
  from public.accounts c left join public.conta_erp10_salida_empresa z on z.account_id = c.id and z.encendida group by c.id
order by 1;
