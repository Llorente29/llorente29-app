-- cambia: public.conta_cliente_suspension · prueba: supabase/staging/sql/20261218_sus3_bitrix_suspendido_prueba.sql
--
-- supabase/migrations/20261218T1701_sus3_bitrix_suspendido_comun.sql
--
-- SUS3 · La parte que CAMBIA EN CALIENTE: un disparador nuevo en public.conta_cliente_suspension (del SUS1, #1189) que apunta
-- en la cola, tras crearse una suspensión o al levantarse, lo que hay que reflejar en Bitrix24. Traga sus fallos
-- (raise log): nunca hace fallar la suspensión ni el levantamiento. No cambia ninguna fila. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261218T1701_sus3_bitrix_suspendido_comun.down.sql.

drop trigger if exists conta_cliente_suspension_bitrix on public.conta_cliente_suspension;
create trigger conta_cliente_suspension_bitrix after insert or update of levantada_at on public.conta_cliente_suspension
  for each row execute function public._conta_bitrix_suspension_encolar();
