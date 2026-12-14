-- supabase/vuelta-atras/20261214T1619_imp4_registro_existente.down.sql
--
-- IMP4 · Vuelta atrás de la 1619: fuera la columna «existente» del registro de importaciones. Va DESPUÉS de las de la 1621 y
-- la 1620.
alter table public.conta_erp10_empresa_importada drop column if exists existente;
