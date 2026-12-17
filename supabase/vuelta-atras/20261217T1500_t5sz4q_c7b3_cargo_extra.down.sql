-- supabase/vuelta-atras/20261217T1500_t5sz4q_c7b3_cargo_extra.down.sql
--
-- Vuelta atrás de la 1500 (C7b3): fuera los disparadores, las funciones y la tabla de cargos extra. Las líneas de cargo extra que ya
-- estén dentro de una nota sin emitir se quedan en ella (son verdad con o sin la 1500); las notas emitidas no se tocan.
drop trigger if exists conta_recibo_cargo_extra on public.conta_recibo;
drop trigger if exists conta_recibo_cargo_extra_borrado on public.conta_recibo;
drop function if exists public._conta_cargo_extra_fusionar();
drop function if exists public._conta_cargo_extra_tras_borrar();
drop function if exists public.conta_cargo_extra_anadir(uuid, uuid, text, integer, numeric, boolean, text);
drop function if exists public.conta_cargo_extra_anular(uuid, text);
drop table if exists public.conta_cargo_extra;
