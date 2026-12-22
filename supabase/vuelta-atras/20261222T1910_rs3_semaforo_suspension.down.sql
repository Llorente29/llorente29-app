-- supabase/vuelta-atras/20261222T1910_rs3_semaforo_suspension.down.sql
-- Vuelta atrás de RS3: fuera todo lo que añadió (no había cambiado nada de antes).
drop trigger if exists conta_recobro_suspension_semaforo on public.conta_recobro_suspension;
drop function if exists public._conta_recobro_suspension_semaforo();
drop function if exists public.conta_recobro_semaforo_estado(uuid);
drop function if exists public.conta_recobro_semaforo_ajuste(uuid, boolean, text);
drop function if exists public.conta_recobro_sin_recorrido(uuid);
drop function if exists public.conta_recobro_semaforo_saltar(uuid, text);
drop function if exists public.conta_recobro_semaforo(uuid);
drop function if exists public._conta_recobro_semaforo(uuid);
drop function if exists public._conta_recobro_deuda_viva(uuid, uuid);
drop table if exists public.conta_recobro_semaforo_motivo;
alter table public.conta_recobro_ajuste drop column if exists semaforo_suspension_por;
alter table public.conta_recobro_ajuste drop column if exists semaforo_suspension_at;
alter table public.conta_recobro_ajuste drop column if exists semaforo_suspension;
