-- Vuelta atrás de supabase/migrations/20261211T0200_a_permisos_anade.sql (después de la de la 0220 y la 0210).
-- Para sin tocar nada si la puerta sigue puesta: sin conta_antes_de_cada_peticion, la API entera (también los pedidos de
-- Folvy) fallaría en cada petición. Primero la vuelta atrás de la 0220. Y si queda alguna acc_limite, la de la 0210.
do $$ begin
  if exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
              where r.rolname = 'authenticator' and array_to_string(s.setconfig, ',') ~ 'pgrst\.db_pre_request=public\.conta_antes_de_cada_peticion') then
    raise exception 'La puerta sigue puesta (pgrst.db_pre_request en authenticator): antes, la vuelta atrás de la 0220.'
      using errcode = '55000';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'acc_limite') then
    raise exception 'Quedan políticas acc_limite: antes, «call public._acc_politicas_quitar();» y la vuelta atrás de la 0210.'
      using errcode = '55000';
  end if;
end $$;
drop function if exists public.conta_acceso_rol_cambiado(uuid, uuid, text, uuid);
drop function if exists public._acc_politicas_completas();
drop function if exists public._acc_trabaja_en_folvy(uuid);
drop function if exists public.conta_antes_de_cada_peticion();
drop function if exists public.conta_acceso_apuntar(uuid, uuid, uuid, text, jsonb);
drop function if exists public.conta_acceso_informe(uuid, date, date, uuid, text);
drop function if exists public.conta_acceso_por_modulo(uuid);
drop function if exists public.conta_acceso_guardar(uuid, uuid, text, jsonb, jsonb, boolean, uuid[]);
drop function if exists public.conta_acceso_de(uuid, uuid);
drop function if exists public.conta_acceso_empresas(uuid);
drop function if exists public._acc_empresas_del_despacho(uuid);
drop function if exists public.conta_acceso_mio();
drop function if exists public.conta_acceso_perfil(text);
drop function if exists public._acc_empresa_ok(uuid);
drop function if exists public._acc_empresas();
drop function if exists public._acc_todas();
drop function if exists public._acc_lee_tabla(text);
drop function if exists public._acc_nivel(text, text);
drop function if exists public._acc_libre();
drop function if exists public._acc_estado();
drop function if exists public._acc_clasificar();
drop table if exists public.conta_acceso_evento;
drop table if exists public.conta_acceso_recurso;
drop table if exists public.conta_acceso_regla;
drop table if exists public.conta_acceso;
