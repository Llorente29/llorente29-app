-- supabase/vuelta-atras/20261219T1200_nawpxz_sem1a_semaforo_autonomos.down.sql
-- SEM1a · vuelta atrás: fuera las funciones y las tres tablas añadidas (nada más se tocó). Se pierden las marcas y lecturas guardadas.
drop function if exists public.conta_semaforo_guardar_lectura(uuid, text, jsonb, text);
drop function if exists public.conta_semaforo_quitar(uuid, text);
drop function if exists public.conta_semaforo_marcar(uuid, text, jsonb);
drop function if exists public.conta_semaforo_desde_lista(uuid);
drop function if exists public.conta_semaforo_anadir(uuid, text[]);
drop function if exists public._conta_semaforo_anadir_codigos(uuid, text[], text, uuid);
drop function if exists public._conta_semaforo_es_despacho(uuid);
drop function if exists public._conta_semaforo_codigo(text);
drop table if exists public.conta_semaforo_marca_historial;
drop table if exists public.conta_semaforo_marca;
drop table if exists public.conta_semaforo_autonomo;
