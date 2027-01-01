-- supabase/vuelta-atras/20270101T1200_s0b9pl_bs2_cambiar_desde_bitrix.down.sql
-- BS2 · la vuelta atrás: conta_bitrix_pestana_hacer y conta_cobro_quien_prepara como estaban, restauradas de su respaldo
-- (_restaurar_funcion comprueba la huella). Lo hecho con ellas se queda (precios de Sumied; se quitan en la ficha).

select public._restaurar_funcion('public.conta_bitrix_pestana_hacer(text, text, text, text, text, jsonb)', '20270101T1200_s0b9pl_bs2_cambiar_desde_bitrix');
select public._restaurar_funcion('public.conta_cobro_quien_prepara(uuid, text)', '20270101T1200_s0b9pl_bs2_cambiar_desde_bitrix');
