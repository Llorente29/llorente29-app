-- supabase/vuelta-atras/20261210T1318_e9e_k14_solo.down.sql
--
-- E9e · Vuelta atrás de la 20261210T1318, en orden inverso:
--   6, 5, 4 y 3. las cuatro funciones de antes, desde su respaldo (byte a byte: _restaurar_funcion PARA si no queda igual);
--   2 y 1. fuera las dos columnas nuevas (la hora del cruce y el ordenante: solo se enseñaban).
-- Después, las funciones de las lecturas (conta-banco-agregador y conta-gocardless-leer) siguen llamando a K14 con la clave de
-- servicio y la base les dirá «Esa empresa no está»: lo apuntan en su registro y siguen (no tumba ninguna lectura).
select public._restaurar_funcion('public.conta_recibos_cobros(uuid,text)', '20261210T1318_e9e_k14_solo');
select public._restaurar_funcion('public.conta_banco_cobros_guardar(uuid,jsonb,text)', '20261210T1318_e9e_k14_solo');
select public._restaurar_funcion('public.conta_banco_cobros_datos(uuid)', '20261210T1318_e9e_k14_solo');
select public._restaurar_funcion('public._conta_banco_cobro_empresa(uuid)', '20261210T1318_e9e_k14_solo');
alter table public.conta_cobro_gocardless drop column if exists banco_cruzado_at;
alter table public.conta_banco_cobro drop column if exists ordenante;
