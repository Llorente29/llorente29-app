-- supabase/vuelta-atras/20261214T2012_crm24_ficha_escribir.down.sql
--
-- CRM24 · Vuelta atrás de la 2012: fuera las funciones, la columna conta_crm_tarea.party_id y la tabla de notas. Las
-- notas escritas y el cliente de cada tarea creada desde la ficha se pierden (las tareas se quedan). Los clientes dados
-- de alta (party) y sus uniones (conta_crm_fuente, como = 'a_mano') se QUEDAN: son datos, no estructura, y el motor de
-- identidad los respeta.
-- sin prueba con datos: solo quita lo que añade la 2012 (tabla, columna y funciones nuevas), sin tocar ninguna fila de antes; el ensayo de producción la pasa entera en ROLLBACK.
drop function if exists public.conta_crm_cliente_alta(uuid, text, text);
drop function if exists public.conta_crm_cliente_tarea(uuid, uuid, jsonb);
drop function if exists public.conta_crm_cliente_nota_borrar(uuid, uuid);
drop function if exists public.conta_crm_cliente_nota_guardar(uuid, uuid, uuid, text, text, boolean);
drop function if exists public._conta_crm_ficha_puedo(uuid, uuid);
drop index if exists public.conta_crm_tarea_party_idx;
alter table public.conta_crm_tarea drop column if exists party_id;
drop table if exists public.conta_crm_cliente_nota;
