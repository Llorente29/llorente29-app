-- Vuelta atrás de 20261211T0900_a01_importar_empresa.sql: quita lo que añadió. Las empresas importadas
-- (inactivas) y sus lecturas se quedan: son datos, no estructura.
drop function if exists public.conta_importar_empresa_erp10_fin(uuid, boolean, text, jsonb);
drop function if exists public.conta_importar_empresa_erp10_terceros(uuid, uuid, jsonb, jsonb);
drop function if exists public.conta_importar_empresa_erp10_alta(uuid, jsonb, uuid, text);
drop table if exists public.conta_erp10_tercero_importado;
drop table if exists public.conta_erp10_empresa_importada;
