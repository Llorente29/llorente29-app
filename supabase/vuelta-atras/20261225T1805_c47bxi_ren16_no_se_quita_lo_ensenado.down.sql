-- supabase/vuelta-atras/20261225T1805_c47bxi_ren16_no_se_quita_lo_ensenado.down.sql
-- conta_renta_quitar vuelve a como estaba.
select public._restaurar_funcion('public.conta_renta_quitar(uuid,uuid[])', '20261225T1805_c47bxi_ren16_no_se_quita_lo_ensenado');
