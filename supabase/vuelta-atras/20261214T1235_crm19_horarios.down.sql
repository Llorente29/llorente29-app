-- supabase/vuelta-atras/20261214T1235_crm19_horarios.down.sql
--
-- CRM19 · Vuelta atrás de la 1235 (después de la de la 1236): fuera las funciones y las tablas nuevas. Lo apuntado en
-- ellas (horarios y ausencias) se pierde: nace con esta tanda.
drop function if exists public.conta_crm_ausencia_volver(uuid, uuid);
drop function if exists public.conta_crm_ausencia_quitar(uuid, uuid);
drop function if exists public.conta_crm_ausencia_guardar(uuid, uuid, jsonb);
drop function if exists public.conta_crm_horario_guardar(uuid, uuid, jsonb, text);
drop function if exists public._conta_crm_hora(text);
drop function if exists public.conta_crm_horarios(uuid);
drop function if exists public._conta_crm_cubro();
drop function if exists public._conta_crm_suplente_de(uuid, uuid);
drop function if exists public._conta_crm_fuera(uuid, uuid, timestamptz);
drop function if exists public._conta_crm_ausencia_nombre(text);
drop table if exists public.conta_crm_ausencia;
drop table if exists public.conta_crm_horario;
drop table if exists public.conta_crm_horario_cuenta;
