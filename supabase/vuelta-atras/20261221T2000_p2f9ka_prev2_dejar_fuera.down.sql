-- supabase/vuelta-atras/20261221T2000_p2f9ka_prev2_dejar_fuera.down.sql
-- PREV2 · vuelta atrás: conta_qbo_solo_como vuelve a la de antes desde su respaldo; fuera lo añadido.
select public._restaurar_funcion('public.conta_qbo_solo_como(uuid,text,jsonb)', '20261221T2000_p2f9ka_prev2_dejar_fuera');
drop trigger if exists conta_recibo_fuera_mes on public.conta_recibo;
drop function if exists public._conta_recibo_fuera_mes();
drop function if exists public.conta_previsto_volver_incluir(uuid, text, uuid);
drop function if exists public.conta_previsto_dejar_fuera(uuid, text, uuid, text);
drop table if exists public.conta_cobro_fuera_mes;
