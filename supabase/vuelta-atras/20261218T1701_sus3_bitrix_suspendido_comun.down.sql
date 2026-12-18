-- supabase/vuelta-atras/20261218T1701_sus3_bitrix_suspendido_comun.down.sql
-- SUS3 · Vuelta atrás de la 1701 (antes que la de la 1700): fuera el disparador. sin prueba con datos aparte: la prueba de staging del SUS3 la pasa entera.
drop trigger if exists conta_cliente_suspension_bitrix on public.conta_cliente_suspension;
