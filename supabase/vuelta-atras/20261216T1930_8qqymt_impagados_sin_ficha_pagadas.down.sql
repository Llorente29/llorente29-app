-- Vuelta atrás: conta_impagados vuelve a como era (el resumen «sin_ficha» cuenta también las cuotas pagadas), desde su respaldo byte a byte.
select public._restaurar_funcion('public.conta_impagados(uuid,date)', '20261216T1930_8qqymt_impagados_sin_ficha_pagadas');
