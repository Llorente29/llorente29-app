-- Vuelta atrás de CNX1. Las conexiones que alguien haya hecho desde Bancos se quitan, con su secreto
-- (sin la función nueva no se podrían leer). Las de siempre se quedan como estaban. Los movimientos, intactos.
delete from public.bank_aggregator_connection where secret_name is null;
delete from vault.secrets where id in (select credencial_ref from public.bank_aggregator_connection where credencial_ref is not null);
drop trigger if exists bank_aggregator_connection_borrar_credencial on public.bank_aggregator_connection;
drop function if exists public._bank_agregador_borrar_credencial();
drop function if exists public.bank_agregador_conexion_guardar(uuid, text, text, date, text);
drop function if exists public.bank_agregador_credencial(uuid);
drop function if exists public.bank_agregador_conexion_quitar(uuid);
alter table public.bank_aggregator_connection drop constraint if exists bank_aggregator_connection_con_credencial;
alter table public.bank_aggregator_connection alter column secret_name set not null;
alter table public.bank_aggregator_connection drop column if exists credencial_ref;
alter table public.bank_aggregator_connection drop column if exists conectada_at;
alter table public.bank_aggregator_connection drop column if exists conectada_por_nombre;
