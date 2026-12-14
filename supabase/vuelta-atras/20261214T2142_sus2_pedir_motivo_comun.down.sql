-- supabase/vuelta-atras/20261214T2142_sus2_pedir_motivo_comun.down.sql
--
-- SUS2 · Vuelta atrás de la 2142 (antes que la de la 2141): fuera el disparador de las tareas y el CHECK vuelve al del
-- SUS1. Los apuntes nuevos de la línea de tiempo (motivo, tareas en pausa, tareas de vuelta) se borran antes: con ellos
-- el CHECK de antes no entra. Las tareas que sigan en pausa vuelven antes, como estaban (la 2141 deshace eso).
-- sin prueba con datos aparte: la prueba de staging del SUS2 la pasa entera al final.
drop trigger if exists conta_cliente_suspension_tareas on public.conta_cliente_suspension;
delete from public.conta_cliente_suspension_evento where tipo in ('motivo', 'tareas_pausa', 'tareas_vuelta');
alter table public.conta_cliente_suspension_evento drop constraint if exists conta_cliente_suspension_evento_tipo_check;
alter table public.conta_cliente_suspension_evento add constraint conta_cliente_suspension_evento_tipo_check
  check (tipo in ('suspendido', 'avisado', 'reactivado', 'levantada', 'otra_suspension'));
