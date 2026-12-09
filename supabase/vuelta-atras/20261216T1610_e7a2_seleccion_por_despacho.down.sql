-- supabase/vuelta-atras/20261216T1610_e7a2_seleccion_por_despacho.down.sql
--
-- E7a2 · Vuelta atrás de la 1610: fuera las dos funciones nuevas (la lista por despacho y la comprobación de despacho).
-- Va después de la de la 1611 (que deja de llamarlas). No hay filas que devolver.
drop function if exists public.conta_seleccion_empresas_de(uuid);
drop function if exists public._conta_es_mi_despacho(uuid);
