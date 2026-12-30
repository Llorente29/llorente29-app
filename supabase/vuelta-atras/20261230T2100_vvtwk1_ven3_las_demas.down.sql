-- supabase/vuelta-atras/20261230T2100_vvtwk1_ven3_las_demas.down.sql
-- sin prueba con datos: nombra ficheros que solo están en producción; se prueba en el ensayo, en ROLLBACK.
-- VEN3 · Las que no han salido vuelven a esperar. Lo que ya está en ERP10 se queda: ERP10 no deja borrar.
update public.conta_venta_papel set estado = 'propuesta', cambiada_en = now() where estado = 'lista' and intentos = 0;
