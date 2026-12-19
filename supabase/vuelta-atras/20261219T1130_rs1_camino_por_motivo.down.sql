-- supabase/vuelta-atras/20261219T1130_rs1_camino_por_motivo.down.sql
-- Vuelta atrás de RS1: las dos funciones, byte a byte como estaban, y fuera lo que la 1130 añadió (funciones nuevas y las tres
-- columnas del interruptor). Staging queda exactamente como antes.
select public._restaurar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261219T1130_rs1_camino_por_motivo');
select public._restaurar_funcion('public._conta_recibo_devuelto_opciones(uuid)', '20261219T1130_rs1_camino_por_motivo');
drop function if exists public.conta_recobro_camino_estado(uuid);
drop function if exists public.conta_recobro_camino_motivo(uuid, boolean, text);
drop function if exists public.conta_recobro_camino(uuid);
drop function if exists public._conta_recobro_camino_de(uuid);
drop function if exists public._conta_recobro_camino_de_causa(text);
alter table public.conta_recobro_ajuste drop column if exists camino_motivo_por;
alter table public.conta_recobro_ajuste drop column if exists camino_motivo_at;
alter table public.conta_recobro_ajuste drop column if exists camino_motivo;
