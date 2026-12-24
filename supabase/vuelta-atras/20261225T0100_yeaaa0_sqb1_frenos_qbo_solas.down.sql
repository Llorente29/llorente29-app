-- supabase/vuelta-atras/20261225T0100_yeaaa0_sqb1_frenos_qbo_solas.down.sql
--
-- SQB1 · La función, como estaba, y fuera la nueva. ANTES hay que apagar el guardado solo de QBO (Ajustes › Contabilidad › «Apuntar solo lo seguro»).
select public._restaurar_funcion('public._conta_factura_segura(uuid)', '20261225T0100_yeaaa0_sqb1_frenos_qbo_solas');
drop function if exists public._conta_factura_freno_cegid(uuid, text, boolean);
