-- supabase/vuelta-atras/20261216T1725_da1b_cruce_otra_empresa.down.sql
--
-- DA1b · La vuelta atrás de la 1725: fuera lo que puso el cruce automático (las filas con movimiento; los disparadores
-- e9f rehacen los recibos), la función y la columna. Lo apuntado por una persona no se toca.
delete from public.conta_gc_cobro_otra_via where movement_id is not null;
-- Los recibos, rehechos ya (los disparadores e9f son diferidos y ALTER TABLE no puede con eventos pendientes).
set constraints all immediate;
drop function if exists public.conta_cruce_otra_empresa(uuid);
alter table public.conta_gc_cobro_otra_via drop column if exists movement_id;
