-- scripts/conta/produccion/cuentas/hoy-indices-recibidas.sql
--
-- LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE.
select 'índice supplier_invoice_sin_sociedad' as clave, case when to_regclass('public.supplier_invoice_sin_sociedad') is null then 'no está' else 'está' end as valor
union all
select 'facturas recibidas', count(*)::text from public.supplier_invoice
order by 1;
