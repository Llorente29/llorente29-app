-- Vuelta atrás de la 20261226T1900 (REP1): las dos funciones como estaban, fuera la nueva y la tabla. Va DESPUÉS de la vuelta atrás de la 1910.
-- El motor que la lee (porBancoBd.ts) se vuelve atrás antes: sin la función, su pasada falla sin guardar nada.
select public._restaurar_funcion('public._conta_cuota_devuelta_pagada(uuid,text)', '20261226T1900_819rdn_rep1_reparto_no_se_rehace');
select public._restaurar_funcion('public._conta_recibo_via_en_palabras(text)', '20261226T1900_819rdn_rep1_reparto_no_se_rehace');
drop function if exists public.conta_banco_cobros_reparto(uuid);
drop table if exists public.conta_gc_cobro_no_debido;
