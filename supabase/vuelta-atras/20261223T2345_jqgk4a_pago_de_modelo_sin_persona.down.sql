-- supabase/vuelta-atras/20261223T2345_jqgk4a_pago_de_modelo_sin_persona.down.sql
-- Vuelta atrás de la 2345: conta_modelo_pagado como estaba, del respaldo byte a byte.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
select public._restaurar_funcion('public.conta_modelo_pagado(uuid,text,text)', '20261223T2345_jqgk4a_pago_de_modelo_sin_persona');
