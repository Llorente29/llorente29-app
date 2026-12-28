-- supabase/vuelta-atras/20261228T0100_khvate_ficha_irpf_por_nif.down.sql
-- Repone lab_ficha como estaba antes de la 20261228T0100_khvate_ficha_irpf_por_nif.
select public._restaurar_funcion('public.lab_ficha(uuid)', '20261228T0100');
