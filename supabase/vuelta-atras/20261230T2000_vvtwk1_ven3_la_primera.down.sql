-- supabase/vuelta-atras/20261230T2000_vvtwk1_ven3_la_primera.down.sql
-- sin prueba con datos: nombra ficheros que solo están en producción; se prueba en el ensayo, en ROLLBACK.
-- VEN3 · La primera vuelve a esperar, si todavía no ha salido, y se retira la que se propuso. Lo que ya está en ERP10 se queda: ERP10 no deja borrar.
update public.conta_venta_papel set estado = 'propuesta', cambiada_en = now() where fichero_id = '7c1021dc-0d60-4a98-a99a-ea9ebad15268' and estado = 'lista';
delete from public.conta_venta_papel where fichero_id = '732fde1c-e177-470d-93f0-565a77e02c6e' and estado = 'propuesta';
