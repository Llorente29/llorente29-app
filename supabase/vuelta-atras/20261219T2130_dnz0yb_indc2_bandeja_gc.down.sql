-- supabase/vuelta-atras/20261219T2130_dnz0yb_indc2_bandeja_gc.down.sql
-- IND-C2 · La vuelta atrás: quita las funciones nuevas y la tabla de marcas «correcto así» (solo guarda marcas de la bandeja; no hay datos de clientes en ella).
drop function if exists public.conta_gc_bandeja_poner_importe(uuid, uuid, text, bigint);
drop function if exists public.conta_gc_bandeja_propuesta(uuid, uuid, text);
drop function if exists public.conta_gc_bandeja_quitar_marca(uuid, text, text);
drop function if exists public.conta_gc_bandeja_correcto(uuid, text, text, text, text);
drop function if exists public.conta_gc_bandeja(uuid, text);
drop function if exists public._conta_gc_propuesta(uuid, date);
drop function if exists public._conta_gc_texto_comparable(text);
drop function if exists public._conta_gc_cargo_esperado(uuid, date);
drop table if exists public.conta_gc_bandeja_marca;
