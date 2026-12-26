-- supabase/vuelta-atras/20261226T1400_150p72_hoy_nexo_fichas_paradas.down.sql
-- La vuelta atrás: la función de antes, de su respaldo. Ningún dato cambia.
select public._restaurar_funcion('public.conta_crm_hoy_fichas(uuid, text, integer, integer)', '20261226T1400_150p72_hoy_nexo_fichas_paradas');
