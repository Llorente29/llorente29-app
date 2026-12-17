-- supabase/vuelta-atras/20261217T1700_y7i1ah_syn1_vinculo_erp10.down.sql
-- Vuelta atrás de SYN1: fuera las dos funciones y la tabla de vínculos (se pierden los números de ERP10 guardados; se recuperan leyendo ERP10).
drop function if exists public.conta_erp10_vinculo_rellenar(uuid);
drop function if exists public.conta_erp10_vinculo_apuntar(uuid, text, text, text, uuid, text, integer, text, integer, integer, text, text);
drop table if exists public.conta_erp10_vinculo;
