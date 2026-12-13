-- supabase/vuelta-atras/20261213T0815_crm15_personas.down.sql
--
-- CRM15 · Vuelta atrás de la 0815: quita la política de subir fotos, las funciones nuevas y la tabla de personas. Lo
-- que ya pasó de una persona a otra con una baja se queda donde está (las tareas, fichas, conversaciones y colas no
-- vuelven solas: deshacer la baja antes, desde la pantalla, si hace falta). Las fotos subidas se quedan en el bucket.
-- Antes, el front tiene que volver a leer conta_crm_equipo (la versión sin CRM15).
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists conta_crm_equipo_subir on storage.objects';
  end if;
end $$;
drop function if exists public.conta_crm_persona_deshacer_baja(uuid, uuid);
drop function if exists public.conta_crm_persona_baja(uuid, text, uuid);
drop function if exists public.conta_crm_persona_lo_suyo(uuid, uuid);
drop function if exists public._conta_crm_lo_suyo(uuid, uuid);
drop function if exists public.conta_crm_persona_guardar(uuid, uuid, jsonb);
drop function if exists public.conta_crm_personas(uuid);
drop function if exists public.conta_crm_puedo_equipo(uuid);
drop function if exists public._conta_crm_admin_de(uuid);
drop table if exists public.conta_crm_persona;
