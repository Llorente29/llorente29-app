-- cambia: public.conta_recobro_suspension · prueba: supabase/staging/sql/20261214_sus1_cliente_suspendido_prueba.sql
-- cambia: public.conta_recibo_control · prueba: supabase/staging/sql/20261214_sus1_cliente_suspendido_prueba.sql
--
-- supabase/migrations/20261214T1913_sus1_cliente_suspendido_comun.sql
--
-- SUS1 · Cliente suspendido en Sumied: la parte que CAMBIA EN CALIENTE. La 1912 (que solo añade) va antes y lo explica.
--   · Un disparador nuevo en public.conta_recobro_suspension (después de cambiar su estado): cuando la suspensión
--     confirmada sale (pasa a «enviado»), el cliente queda suspendido en esa empresa y se avisa al equipo.
--   · Un disparador nuevo en public.conta_recibo_control (después de crear un recibo o cambiar su estado): si su cliente
--     está suspendido en esa empresa y ya no debe nada, se reactiva solo y se avisa.
--   Los dos tragan sus fallos (raise log): nunca hacen fallar el envío, la lectura de GoCardless ni el banco.
-- No cambia ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T1913_sus1_cliente_suspendido_comun.down.sql.

drop trigger if exists conta_recobro_suspension_marca_cliente on public.conta_recobro_suspension;
create trigger conta_recobro_suspension_marca_cliente after update of estado on public.conta_recobro_suspension
  for each row execute function public._conta_cliente_suspender_al_enviar();

drop trigger if exists conta_recibo_control_reactiva_cliente on public.conta_recibo_control;
create trigger conta_recibo_control_reactiva_cliente after insert or update of estado on public.conta_recibo_control
  for each row execute function public._conta_cliente_reactivar_al_pagar();
