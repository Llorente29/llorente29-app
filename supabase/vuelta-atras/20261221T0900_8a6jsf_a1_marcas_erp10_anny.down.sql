-- supabase/vuelta-atras/20261221T0900_8a6jsf_a1_marcas_erp10_anny.down.sql
-- A1 · La vuelta atrás: la 597 sin % (como entró el 14/12) y las marcas de ERP10 a nulo (las columnas se quedan: añadir no se deshace).
-- cambia: public.conta_erp10_vinculo, public.conta_estimacion_emitida · prueba: supabase/staging/sql/20261221_a1_marcas_erp10_prueba.sql
update public.conta_estimacion_emitida set retencion_pct = null
 where id = '5dc4d54d-6912-42d7-a0a8-0e461a43e479' and company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and retencion_pct = 15;
update public.conta_erp10_vinculo set tipo_factura_erp10 = null, clave340_erp10 = null
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and (tipo_factura_erp10 is not null or clave340_erp10 is not null);
