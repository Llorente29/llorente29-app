-- supabase/vuelta-atras/20261222T0200_lzr0vh_btar_traer_lote.down.sql
-- La vuelta atrás de la BTAR 0200: conta_crm_tarea_traer, como estaba.
select public._restaurar_funcion('public.conta_crm_tarea_traer(uuid,jsonb)', '20261222T0200_lzr0vh_btar_traer_lote');
