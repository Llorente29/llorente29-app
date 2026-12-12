-- supabase/vuelta-atras/20261202T2035_a14_pdf_retencion_porcentaje.down.sql
--
-- A14 · vuelta atrás de 20261202T2035: conta_qbo_pdf_de_emitidas desde su respaldo (la de la R23g), sin retencion_pct ni
-- retencion_tipos. OJO: con ella, datosDeEmitida no hace el PDF de una factura con retención (no sabe su porcentaje): mejor
-- sin PDF que con «0 %».
select public._restaurar_funcion('public.conta_qbo_pdf_de_emitidas(uuid,text)', '20261202T2035_a14_pdf_retencion_porcentaje');
