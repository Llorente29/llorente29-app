-- Vuelta atrás de 20261229T0905_pfqogm_chb3_los_dos_usuarios_de_julio: vuelve la comprobación de antes y se quita la medida. No hay datos que deshacer.
-- sin prueba con datos: la función vuelve de _respaldar_funcion y la otra solo lee.
drop function if exists public.conta_bitrix_julios_medir(uuid, text);
select public._restaurar_funcion('public.conta_bitrix_directos_de(uuid,text,boolean)', '20261229T0905_pfqogm_chb3_los_dos_usuarios_de_julio');
