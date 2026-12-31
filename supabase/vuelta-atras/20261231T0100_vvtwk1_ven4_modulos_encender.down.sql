-- supabase/vuelta-atras/20261231T0100_vvtwk1_ven4_modulos_encender.down.sql
-- sin prueba con datos: nombra empresas que solo están en producción; se prueba en el ensayo, en ROLLBACK.
-- VEN4 · Apaga la salida de las dos empresas y las ventas que no han salido vuelven a esperar. Lo que ya está en ERP10 se queda: ERP10 no deja borrar.
-- Una que se ha cortado a medias (fallo o enviando) se queda como está: puede estar en ERP10 y la mira una persona.
-- Y si la revisión de las 07:10 las ha sacado «de prueba» al verlas encendidas, vuelven a prueba: sin eso dejarían de traer sus libros.
-- Las dos que ya estaban siguen apuntadas: es verdad que están.
update public.conta_erp10_salida_empresa set encendida = false, cambiado_en = now(), cambiado_por_nombre = 'Sumied (vuelta atrás de VEN4)'
 where company_id in ('87d01dbe-d394-4c23-8361-6db0db3829f1', '0b652c95-8884-43aa-90ce-362d1287bad8') and encendida;
update public.conta_venta_papel set estado = 'propuesta', cambiada_en = now()
 where estado = 'lista' and intentos = 0 and company_id in ('87d01dbe-d394-4c23-8361-6db0db3829f1', '0b652c95-8884-43aa-90ce-362d1287bad8');
update public.conta_alta_bloque_item set estado = 'en_prueba', en_salida_en = null, causa_texto = null, actualizado_en = now()
 where id in ('28450cdc-877a-4d18-b2b8-932f1e968013', '54ce60c4-4a07-4621-81b0-216339082a13') and estado = 'en_salida' and causa_texto = 'Encendida a mano en Ajustes › Salida a ERP10.';
update public.conta_erp10_salida_empresa z set en_prueba_item = i.id from public.conta_alta_bloque_item i
 where z.company_id = i.company_id and z.en_prueba_item is null and not z.encendida and i.estado = 'en_prueba' and i.id in ('28450cdc-877a-4d18-b2b8-932f1e968013', '54ce60c4-4a07-4621-81b0-216339082a13');
