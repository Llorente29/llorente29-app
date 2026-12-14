-- supabase/vuelta-atras/20261214T1730_bie1_bienes_de_inversion.down.sql
--
-- BIE1 · Vuelta atrás de la 1730: fuera las funciones y las cuatro tablas (bienes de inversión, su amortización por año, el
-- personal y los meses de cada actividad). OJO: lo que se haya traído de ERP10 o apuntado en Inmovilizado se va con ellas (la
-- 1730 solo añade: antes de ella no había nada de esto). Volver a importar el fichero lo trae otra vez.
drop function if exists public.conta_estimacion_bien_borrar(uuid, uuid);
drop function if exists public.conta_estimacion_bien_baja(uuid, uuid, date, text, numeric);
drop function if exists public.conta_estimacion_bien_guardar(uuid, jsonb);
drop function if exists public.conta_importar_empresa_erp10_bienes_recuento(uuid);
drop function if exists public.conta_importar_empresa_erp10_bienes(uuid, jsonb, jsonb, jsonb, jsonb);
drop table if exists public.conta_estimacion_actividad_meses;
drop table if exists public.conta_estimacion_personal;
drop table if exists public.conta_estimacion_bien_amortizacion;
drop table if exists public.conta_estimacion_bien;
