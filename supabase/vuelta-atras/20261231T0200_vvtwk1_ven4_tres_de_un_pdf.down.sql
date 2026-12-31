-- supabase/vuelta-atras/20261231T0200_vvtwk1_ven4_tres_de_un_pdf.down.sql
-- sin prueba con datos: nombra ficheros que solo están en producción; se prueba en el ensayo, en ROLLBACK.
-- VEN4 · Las que no han salido vuelven a esperar. Lo que ya está en ERP10 se queda: ERP10 no deja borrar.
update public.conta_venta_papel set estado = 'propuesta', cambiada_en = now()
 where estado = 'lista' and intentos = 0 and fichero_id in ('a6e8fb25-a142-4e32-99ad-f7c387483afd', '926784bc-ba7e-4823-a60a-6b4d6871b5b5', 'aee9d438-c34e-45b3-8c88-26b35e350a43');
