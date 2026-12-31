-- supabase/vuelta-atras/20261231T0100_vvtwk1_ven4_modulos_encender.down.sql
-- sin prueba con datos: nombra empresas que solo están en producción; se prueba en el ensayo, en ROLLBACK.
-- VEN4 · Apaga la salida de las dos empresas y las ventas que no han salido vuelven a esperar. Lo que ya está en ERP10 se queda: ERP10 no deja borrar.
-- Las dos que ya estaban siguen apuntadas: es verdad que están.
update public.conta_erp10_salida_empresa set encendida = false, cambiado_en = now(), cambiado_por_nombre = 'Sumied (vuelta atrás de VEN4)'
 where company_id in ('87d01dbe-d394-4c23-8361-6db0db3829f1', '0b652c95-8884-43aa-90ce-362d1287bad8') and encendida;
update public.conta_venta_papel set estado = 'propuesta', cambiada_en = now()
 where estado = 'lista' and intentos = 0 and company_id in ('87d01dbe-d394-4c23-8361-6db0db3829f1', '0b652c95-8884-43aa-90ce-362d1287bad8');
