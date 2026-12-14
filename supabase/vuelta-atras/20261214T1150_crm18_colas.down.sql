-- supabase/vuelta-atras/20261214T1150_crm18_colas.down.sql
--
-- CRM18 · Vuelta atrás de la 1150 (después de la de la 1151): fuera las funciones nuevas y las columnas que añadió.
-- Las colas y su gente se quedan (son de la CW8); se pierde qué canales, límite, departamento y pausa tenían, y la
-- cola por la que llegó cada ficha (las fichas siguen con su dueño).

drop function if exists public.conta_crm_cola_pausa(uuid, uuid, boolean);
drop function if exists public.conta_crm_cola_borrar(uuid, uuid);
drop function if exists public.conta_crm_cola_guardar(uuid, uuid, jsonb);
drop function if exists public.conta_crm_colas(uuid);
drop function if exists public._conta_crm_conv_visibles();
drop function if exists public._conta_crm_conv_veo(uuid);
drop function if exists public._conta_crm_mis_colas();
drop function if exists public._conta_crm_cola_t_ficha();
drop function if exists public._conta_crm_cola_t_correo();
drop function if exists public._conta_crm_cola_repartir_conversacion(uuid);
drop function if exists public._conta_crm_cola_de(uuid, text);
drop function if exists public._conta_crm_cola_repartir(uuid, boolean);
drop function if exists public._conta_crm_cola_gente(uuid);
drop function if exists public._conta_crm_cola_carga(uuid, uuid);

alter table public.conta_crm_registro drop column if exists asignado_motivo;
alter table public.conta_crm_registro drop column if exists cola_id;
alter table public.conta_crm_canal_cola_persona drop column if exists pausa_por;
alter table public.conta_crm_canal_cola_persona drop column if exists pausa_at;
alter table public.conta_crm_canal_cola drop column if exists descripcion;
alter table public.conta_crm_canal_cola drop column if exists limite;
alter table public.conta_crm_canal_cola drop column if exists departamento_id;
alter table public.conta_crm_canal_cola drop column if exists canales;
