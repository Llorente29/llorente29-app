-- supabase/vuelta-atras/20261212T2140_f3b1_lineas_al_decidir.down.sql
--
-- F3b-1 · Vuelta atrás de la 2140: conta_banco_decision_deshacer vuelve a la del F3c-1 (desde su respaldo de la 2140) y fuera
-- las funciones nuevas y conta_cobro_emision (son los motivos, que se vuelven a calcular: no se pierde ningún dato de facturación).
-- Las líneas de factura que se apuntaron solas se quedan como están (son filas normales de conta_cegid_incidencia, «mandada» y
-- solo en Sumied, las mismas que dejaba «Añadir»): se emiten o se quitan como siempre. Antes, devolver conta-f3-apuntar a nada
-- (o dejar de llamarla desde la pantalla).
drop function if exists public.conta_f3_decidir(uuid, text, text, text, integer, text, text, text, jsonb);
drop function if exists public.conta_f3_apuntar(uuid, text, jsonb);
drop function if exists public.conta_f3_numerar_fichas(uuid, uuid[]);
drop function if exists public._conta_f3_guardar(uuid, text, jsonb, text, text);
drop function if exists public._conta_f3_emitida(uuid, text);
drop function if exists public._conta_f3_vivas(uuid, text);
drop function if exists public._conta_f3_ficha(uuid, integer);
drop table if exists public.conta_cobro_emision;

-- conta_banco_decision_deshacer, como estaba antes de la 2140 (su respaldo).
select public._restaurar_funcion('public.conta_banco_decision_deshacer(uuid,text)', '20261212T2140_f3b1_lineas_al_decidir');
