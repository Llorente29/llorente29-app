-- supabase/vuelta-atras/20261210T2245_e9b5_recibo_pagado_por_el_banco.down.sql
--
-- E9b · paso 5 · Vuelta atrás de la 20261210T2245, en orden inverso:
--   2. la función de igualar, la de antes, desde su respaldo (byte a byte);
--   1. fuera _conta_recibo_via_en_palabras.
-- No toca datos: los recibos que la lectura de la noche haya pasado a «pagado» se quedan así (la función de antes no
-- cambia un pagado); si hiciera falta devolverlos, se igualan otra vez con la de antes tras poner su estado a mano.

-- 2 · Igualar, la de antes
select public._restaurar_funcion('public.conta_recibos_control_igualar(uuid,text)', '20261210T2245_e9b5_recibo_pagado_por_el_banco');

-- 1 · La vía en palabras, fuera
drop function if exists public._conta_recibo_via_en_palabras(text);
