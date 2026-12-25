-- supabase/vuelta-atras/20261225T2305_c47bxi_ren20_presentar_con_visto.down.sql
--
-- REN20 · la vuelta atrás: conta_renta_mover, la de antes, restaurada byte a byte del respaldo.
select public._restaurar_funcion('public.conta_renta_mover(uuid,uuid,date,bigint,text)', '20261225T2305_c47bxi_ren20_presentar_con_visto');
