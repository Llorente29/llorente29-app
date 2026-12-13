-- supabase/vuelta-atras/20261213T1035_crm17_roles.down.sql
--
-- CRM17 · Vuelta atrás de la 1035: quita los roles del despacho (conta_crm_rol_def) y las funciones nuevas. Va después
-- de la de la 1036 (que deja las políticas y funciones de antes, que ya no usan estas). Antes, el front tiene que dejar
-- de leerlos (la versión sin CRM17).

-- Lo nuevo, fuera.
drop function if exists public.conta_crm_rol_borrar(uuid, text, text);
drop function if exists public.conta_crm_rol_guardar(uuid, text, jsonb);
drop function if exists public.conta_crm_rol_personas(uuid);
drop function if exists public.conta_crm_roles(uuid);
drop function if exists public._conta_crm_mi_gente(text);
drop function if exists public._conta_crm_gente_de(uuid, uuid);
drop function if exists public._conta_crm_departamento_usuarios(uuid);
drop function if exists public._conta_crm_cambio();
drop function if exists public._conta_crm_alcance(text);
drop function if exists public._conta_crm_nivel(jsonb);
drop function if exists public._conta_crm_mis_permisos();
drop function if exists public._conta_crm_rol_de(uuid, uuid);
drop function if exists public._conta_crm_roles_de(uuid);
drop function if exists public._conta_crm_rol_serie();
drop table if exists public.conta_crm_rol_def;
