-- supabase/vuelta-atras/20261214T2141_sus2_pedir_motivo.down.sql
--
-- SUS2 · Vuelta atrás de la 2141 (después de la de la 2142): las tareas que sigan «En pausa por impago» vuelven como
-- estaban, y fuera las funciones y las columnas nuevas. Nada más se toca.
update public.conta_crm_tarea t
   set estado = coalesce(nullif(t.pausa_antes ->> 'estado', ''), 'pendiente'), esperando_motivo = t.pausa_antes ->> 'motivo',
       esperando_hasta = nullif(t.pausa_antes ->> 'hasta', '')::timestamptz
 where t.pausa_suspension_id is not null and t.hecha_at is null and t.archivado_at is null
   and t.estado = 'esperando' and t.esperando_motivo = 'En pausa por impago';
drop function if exists public.conta_cliente_suspension_bloqueos_guardar(uuid, jsonb);
drop function if exists public.conta_cliente_suspension_bloqueos_leer(uuid);
drop function if exists public.conta_cliente_suspension_motivo(uuid[], text, text, text);
drop function if exists public.conta_cliente_suspension_pedir_presentar(uuid[]);
drop function if exists public._conta_nif_casar(text);
drop function if exists public.conta_cliente_suspension_pedir(uuid, text, uuid);
drop function if exists public._conta_cliente_suspension_tareas();
drop function if exists public._conta_cliente_tareas_reanudar(uuid);
drop function if exists public._conta_cliente_tareas_pausar(uuid);
drop function if exists public._conta_suspension_ajuste_si(uuid, text);
alter table public.conta_crm_tarea drop column if exists pausa_antes;
alter table public.conta_crm_tarea drop column if exists pausa_suspension_id;
alter table public.conta_recobro_suspension_ajuste drop column if exists pausar_tareas;
alter table public.conta_recobro_suspension_ajuste drop column if exists motivo_presentar;
alter table public.conta_recobro_suspension_ajuste drop column if exists motivo_etapas;
alter table public.conta_recobro_suspension_ajuste drop column if exists motivo_tareas;
