-- supabase/migrations/20261223T2200_5mwsfb_suplido_que_no_computa.sql
--
-- DIF10 · EL SUPLIDO QUE ERP10 LLEVA EN UN GRUPO QUE NO COMPUTA: la columna (la función que la escribe, en la 2210, que va detrás).
-- AÑADE una columna con su valor por defecto: no reescribe la tabla y ninguna fila cambia. Se puede pasar dos veces.
-- Vuelta atrás: ninguna; la columna se queda (la pantalla la pide al leer las emitidas y con su valor por defecto no cambia nada).

alter table public.conta_estimacion_emitida add column if not exists suplido_no_computa boolean not null default false;
comment on column public.conta_estimacion_emitida.suplido_no_computa is 'DIF10 · ERP10 lleva el suplido de esta emitida en un grupo que no computa (el 10): no es ingreso en la 01 del 130; solo sale en el listado de suplidos.';
