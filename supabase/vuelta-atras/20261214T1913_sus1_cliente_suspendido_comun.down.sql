-- supabase/vuelta-atras/20261214T1913_sus1_cliente_suspendido_comun.down.sql
--
-- SUS1 · Vuelta atrás de la 1913 (antes que la de la 1912): fuera los dos disparadores. Los envíos y los recibos siguen
-- igual (los disparadores no los cambiaban).
-- sin prueba con datos: solo quita dos disparadores, que no guardan nada.
drop trigger if exists conta_recobro_suspension_marca_cliente on public.conta_recobro_suspension;
drop trigger if exists conta_recibo_control_reactiva_cliente on public.conta_recibo_control;
