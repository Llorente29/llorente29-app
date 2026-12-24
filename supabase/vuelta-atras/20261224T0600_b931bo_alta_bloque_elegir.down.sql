-- supabase/vuelta-atras/20261224T0600_b931bo_alta_bloque_elegir.down.sql
-- El alta en bloque, otra vez en su orden de antes y sin «Para mirar después». Las dos columnas se quedan (vacías no estorban).
select public._restaurar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261224T0600_b931bo_alta_bloque_elegir');
drop function if exists public.conta_alta_bloque_aplazar(uuid, text, boolean);
drop function if exists public.conta_alta_bloque_esperando(uuid);
drop function if exists public._conta_alta_bloque_esperando(uuid);
