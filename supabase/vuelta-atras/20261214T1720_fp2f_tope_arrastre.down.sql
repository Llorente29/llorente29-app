-- supabase/vuelta-atras/20261214T1720_fp2f_tope_arrastre.down.sql
--
-- FP2f · La vuelta atrás de la 1720: las dos funciones vuelven a las de antes desde su respaldo (byte a byte; el tope,
-- solo el recibo) y fuera _conta_recobro_tope. No hay filas que devolver.
select public._restaurar_funcion('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)', '20261214T1720_fp2f_tope_arrastre');
select public._restaurar_funcion('public.conta_enlace_pago_recibo(uuid,integer)', '20261214T1720_fp2f_tope_arrastre');
drop function if exists public._conta_recobro_tope(uuid);
