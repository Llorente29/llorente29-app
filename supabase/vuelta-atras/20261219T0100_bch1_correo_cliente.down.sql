-- supabase/vuelta-atras/20261219T0100_bch1_correo_cliente.down.sql
--
-- BCH · Vuelta atrás de la 0100 (después de las de la 0115, 0110 y 0105): quita los dos disparadores, las funciones,
-- la tabla de cambios y las columnas nuevas (nulas: nada las usaba antes).
-- sin prueba con datos aparte: la prueba de staging de la tanda la ensaya.
set local lock_timeout = '5s';
drop trigger if exists conta_crm_cliente_responsable_bch_cola on public.conta_crm_cliente_responsable;
drop function if exists public.conta_crm_tareas_repartir_cola(uuid);
drop function if exists public._conta_crm_bch_t_cliente_responsable();
drop function if exists public._conta_crm_bch_repartir_cola(uuid, uuid);
drop trigger if exists conta_crm_tarea_b_cola_bandeja on public.conta_crm_tarea;
drop trigger if exists conta_crm_canal_conversacion_bch_cliente on public.conta_crm_canal_conversacion;
drop function if exists public.conta_crm_tareas_cola_bandeja(uuid);
drop function if exists public._conta_crm_bch_t_tarea();
drop function if exists public._conta_crm_bch_responsable(uuid, uuid, uuid, uuid);
drop function if exists public.conta_crm_canal_por_revisar(uuid);
drop function if exists public._conta_crm_bch_t_conversacion();
drop function if exists public._conta_crm_correo_cliente(uuid, text);
drop function if exists public._conta_crm_correo_del_despacho(uuid, text);
drop function if exists public._conta_crm_correo_en_lista(text, text);
drop function if exists public._conta_crm_correo_normal(text);
drop table if exists public.conta_crm_bch_cambio;
alter table public.conta_crm_tarea drop column if exists cola;
alter table public.conta_crm_canal_conversacion drop column if exists cliente_candidatos;
alter table public.conta_crm_canal_conversacion drop column if exists cliente_revisar_at;
