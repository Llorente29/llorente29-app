-- supabase/vuelta-atras/20261219T1330_mkl49i_cb2_control_en_revisar.down.sql
-- CB2 · vuelta atrás: conta_notas_emitir vuelve a la de antes desde su respaldo y fuera la función añadida.
select public._restaurar_funcion('public.conta_notas_emitir(uuid,text,text)', '20261219T1330_mkl49i_cb2_control_en_revisar');
drop function if exists public.conta_cobro_dejar_fuera(uuid, text);
