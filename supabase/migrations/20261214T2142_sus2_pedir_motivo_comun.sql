-- cambia: public.conta_cliente_suspension_evento · prueba: supabase/staging/sql/20261214_sus2_pedir_motivo_prueba.sql
-- cambia: public.conta_cliente_suspension · prueba: supabase/staging/sql/20261214_sus2_pedir_motivo_prueba.sql
--
-- supabase/migrations/20261214T2142_sus2_pedir_motivo_comun.sql
--
-- SUS2 · Pedir motivo con un cliente suspendido: la parte que CAMBIA EN CALIENTE. La 2141 (que solo añade) va antes y lo
-- explica. Las dos tablas son del SUS1 (#1189, 14/12) y solo las escriben sus funciones:
--   · public.conta_cliente_suspension_evento: el CHECK de «tipo» solo AMPLÍA (suma «motivo», «tareas_pausa» y
--     «tareas_vuelta»); las filas de hoy siguen valiendo.
--   · public.conta_cliente_suspension: un disparador nuevo (después de crearla o de cambiar levantada_at) que pausa sus
--     tareas si la empresa lo tiene encendido y las devuelve al levantarse. Traga sus fallos (raise log): nunca hace fallar
--     la suspensión ni el levantamiento.
-- No cambia ninguna fila. Nada en el camino del pedido. El real lo lanza Julio.
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T2142_sus2_pedir_motivo_comun.down.sql.

alter table public.conta_cliente_suspension_evento drop constraint if exists conta_cliente_suspension_evento_tipo_check;
alter table public.conta_cliente_suspension_evento add constraint conta_cliente_suspension_evento_tipo_check
  check (tipo in ('suspendido', 'avisado', 'reactivado', 'levantada', 'otra_suspension', 'motivo', 'tareas_pausa', 'tareas_vuelta'));

drop trigger if exists conta_cliente_suspension_tareas on public.conta_cliente_suspension;
create trigger conta_cliente_suspension_tareas after insert or update of levantada_at on public.conta_cliente_suspension
  for each row execute function public._conta_cliente_suspension_tareas();
