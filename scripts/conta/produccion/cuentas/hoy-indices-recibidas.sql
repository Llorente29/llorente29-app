-- scripts/conta/produccion/cuentas/hoy-indices-recibidas.sql
--
-- LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. Solo mira si el índice está: no cuenta filas de supplier_invoice, que crece sola.
select 'índice supplier_invoice_sin_sociedad' as clave, case when to_regclass('public.supplier_invoice_sin_sociedad') is null then 'no está' else 'está' end as valor;
