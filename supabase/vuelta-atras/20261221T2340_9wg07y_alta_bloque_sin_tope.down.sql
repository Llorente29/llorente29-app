-- supabase/vuelta-atras/20261221T2340_9wg07y_alta_bloque_sin_tope.down.sql
-- Vuelta atrás: el tope de 30 vuelve. «not valid» para que un lote grande ya creado no la impida (ese lote sigue su curso).
select public._restaurar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261221T2340_9wg07y_alta_bloque_sin_tope');
alter table public.conta_alta_bloque drop constraint if exists conta_alta_bloque_n_items_check;
alter table public.conta_alta_bloque add constraint conta_alta_bloque_n_items_check check (n_items >= 1 and n_items <= 30) not valid;
