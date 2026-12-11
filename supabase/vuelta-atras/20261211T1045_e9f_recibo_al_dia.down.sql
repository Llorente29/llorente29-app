-- supabase/vuelta-atras/20261211T1045_e9f_recibo_al_dia.down.sql
--
-- E9f · Vuelta atrás de la 20261211T1045, en orden inverso:
--   5. fuera los disparadores de las cinco tablas;
--   4 y 3. fuera las dos funciones de los disparadores;
--   2. conta_recibos_control_rehacer, la de antes, desde su respaldo (byte a byte);
--   1. fuera _conta_recibos_control_rehacer_desde.
-- No toca datos: los recibos que los disparadores hayan puesto al día se quedan así (son lo que habría hecho la lectura de
-- la noche, con la misma función de igualar).

-- 5 · Los disparadores
drop trigger if exists e9f_recibos_al_dia on public.conta_gc_cobro;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_gc_cobro;
drop trigger if exists e9f_recibos_al_dia on public.conta_banco_cobro_tarjeta;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_banco_cobro_tarjeta;
drop trigger if exists e9f_recibos_al_dia on public.conta_gc_cobro_otra_via;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_gc_cobro_otra_via;
drop trigger if exists e9f_recibos_al_dia on public.conta_banco_cobro_recibo;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_banco_cobro_recibo;
drop trigger if exists e9f_recibos_al_dia on public.conta_banco_cobro;
drop trigger if exists e9f_recibos_al_dia_apunta on public.conta_banco_cobro;

-- 4 y 3 · Las funciones de los disparadores
drop function if exists public._conta_recibos_al_dia_rehace();
drop function if exists public._conta_recibos_al_dia_apunta();

-- 2 · Rehacer, la de antes
select public._restaurar_funcion('public.conta_recibos_control_rehacer(uuid,text)', '20261211T1045_e9f_recibo_al_dia');

-- 1 · El bucle, fuera (ya no lo llama nadie)
drop function if exists public._conta_recibos_control_rehacer_desde(uuid, date);
