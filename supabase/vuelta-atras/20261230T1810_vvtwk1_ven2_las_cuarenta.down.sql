-- supabase/vuelta-atras/20261230T1810_vvtwk1_ven2_las_cuarenta.down.sql
--
-- VEN2 · Fuera las ventas que no han llegado a ERP10. La que ya está allí se queda apuntada: ERP10 no deja borrar por la conexión.
delete from public.conta_venta_papel where numero_erp10 is null and estado in ('propuesta', 'lista', 'parada');
