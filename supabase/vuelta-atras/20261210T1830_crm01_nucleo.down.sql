-- supabase/vuelta-atras/20261210T1830_crm01_nucleo.down.sql
--
-- CRM01 · Vuelta atrás de la 1830: quita el núcleo del CRM entero (sus tablas, con lo que tengan, y sus funciones).
-- Nada que existiera antes cambia: conta_crm y conta_crm_bitrix (la conexión con un CRM externo) no se tocan. Va después
-- de la de la 1832. Al final, los permisos de ERP10 se vuelven a clasificar (si están) para que no quede ninguna fila
-- de conta_acceso_recurso de lo que ya no existe.
drop function if exists public.conta_crm_purgar(uuid, uuid);
drop function if exists public.conta_crm_recuperar(uuid, text);
drop function if exists public.conta_crm_archivar(uuid, text);
drop function if exists public.conta_crm_mover(uuid, uuid, text);
drop function if exists public.conta_crm_crear_registro(uuid, text, jsonb, text);
drop function if exists public.conta_crm_crear_embudo(uuid, text, text, text, jsonb);
drop function if exists public.conta_crm_crear_objeto(uuid, text, text, text, text, jsonb, text);
drop function if exists public._conta_crm_es_admin(uuid);
drop function if exists public.conta_crm_buscar_registro_por_contacto(uuid, text, text);
drop function if exists public.conta_crm_registrar_actividad(uuid, uuid, text, jsonb, text);
drop table if exists public.conta_crm_tarea;
drop table if exists public.conta_crm_actividad;
drop table if exists public.conta_crm_evento;
drop table if exists public.conta_crm_borrado;
drop table if exists public.conta_crm_registro;
drop table if exists public.conta_crm_vista;
drop table if exists public.conta_crm_paso;
drop table if exists public.conta_crm_embudo;
drop table if exists public.conta_crm_atributo;
drop table if exists public.conta_crm_objeto;
drop table if exists public.conta_crm_rol;
drop function if exists public._conta_crm_tarea_despues();
drop function if exists public._conta_crm_tarea_antes();
drop function if exists public._conta_crm_actividad_inmutable();
drop function if exists public._conta_crm_actividad_despues();
drop function if exists public._conta_crm_registro_despues();
drop function if exists public._conta_crm_registro_antes();
drop function if exists public._conta_crm_regla();
drop function if exists public._conta_crm_origen();
drop function if exists public._conta_crm_puede(uuid, uuid, text, boolean);
drop function if exists public._conta_crm_equipo_de(uuid, uuid);
drop function if exists public._conta_crm_mi_equipo();
drop function if exists public._conta_crm_mi_rol();
drop function if exists public._conta_crm_correo(text);
drop function if exists public._conta_crm_tel(text);
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
