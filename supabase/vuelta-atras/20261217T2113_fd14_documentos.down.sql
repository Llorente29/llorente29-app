-- supabase/vuelta-atras/20261217T2113_fd14_documentos.down.sql
--
-- FD14 · Vuelta atrás de los documentos de la ficha: deja la base como estaba. _conta_crm_veo, _conta_crm_cuenta_de y
-- conta_crm_tareas_repasar vuelven a las de antes (del respaldo); se quitan las funciones, las dos tablas nuevas, las
-- columnas nuevas de conta_crm_archivo y su objeto «cliente». Para no borrar nada en silencio, SE NIEGA si ya hay algún
-- documento de cliente subido (objeto «cliente») o alguna petición hecha: entonces la vuelta atrás es una decisión de
-- Julio, no un deshacer automático.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
do $$ begin
  if exists (select 1 from public.conta_crm_archivo where objeto = 'cliente')
     or (to_regclass('public.conta_crm_documento_peticion') is not null and exists (select 1 from public.conta_crm_documento_peticion)) then
    raise exception 'FD14: ya hay documentos de clientes o peticiones; la vuelta atrás los borraría. Para y avisa a Julio.' using errcode = 'P0001';
  end if;
end $$;
do $$ begin
  if exists (select 1 from public.funcion_respaldo where firma = 'public._conta_crm_veo(text,uuid)' and migracion = '20261217T2113_fd14_documentos') then
    perform public._restaurar_funcion('public._conta_crm_veo(text,uuid)', '20261217T2113_fd14_documentos');
  elsif position('FD14' in coalesce(pg_get_functiondef(to_regprocedure('public._conta_crm_veo(text,uuid)')), '')) > 0 then
    raise exception 'public._conta_crm_veo(text,uuid) es la de FD14 y no hay respaldo: no se puede dejar como estaba.' using errcode = 'P0002';
  end if;
end $$;
do $$ begin
  if exists (select 1 from public.funcion_respaldo where firma = 'public._conta_crm_cuenta_de(text,uuid)' and migracion = '20261217T2113_fd14_documentos') then
    perform public._restaurar_funcion('public._conta_crm_cuenta_de(text,uuid)', '20261217T2113_fd14_documentos');
  elsif position('FD14' in coalesce(pg_get_functiondef(to_regprocedure('public._conta_crm_cuenta_de(text,uuid)')), '')) > 0 then
    raise exception 'public._conta_crm_cuenta_de(text,uuid) es la de FD14 y no hay respaldo: no se puede dejar como estaba.' using errcode = 'P0002';
  end if;
end $$;
do $$ begin
  if exists (select 1 from public.funcion_respaldo where firma = 'public.conta_crm_tareas_repasar(integer)' and migracion = '20261217T2113_fd14_documentos') then
    perform public._restaurar_funcion('public.conta_crm_tareas_repasar(integer)', '20261217T2113_fd14_documentos');
  elsif position('FD14' in coalesce(pg_get_functiondef(to_regprocedure('public.conta_crm_tareas_repasar(integer)')), '')) > 0 then
    raise exception 'public.conta_crm_tareas_repasar(integer) es la de FD14 y no hay respaldo: no se puede dejar como estaba.' using errcode = 'P0002';
  end if;
end $$;
drop function if exists public.conta_crm_documento_requerido_guardar(uuid, uuid, text, text, integer, boolean, integer);
drop function if exists public.conta_crm_documentos_de_serie(uuid);
drop function if exists public._conta_crm_documentos_de_serie(uuid);
drop function if exists public.conta_crm_documentos_repasar(integer);
drop function if exists public.conta_crm_documentos_pedir(uuid, uuid, uuid[], text, text, date);
drop function if exists public.conta_crm_documento_archivar(uuid, boolean);
drop function if exists public.conta_crm_documento_guardar(uuid, uuid, text, text, text, bigint, uuid, date, text, uuid);
drop function if exists public._conta_crm_doc_cerrar_peticiones(uuid, uuid);
drop function if exists public.conta_crm_documentos_de_mensaje(uuid, uuid);
drop function if exists public.conta_crm_documentos_cliente(uuid, uuid);
drop function if exists public._conta_crm_doc_destino(uuid, uuid);
drop function if exists public._conta_crm_doc_estado(uuid, uuid);
drop function if exists public._conta_crm_doc_tipo(uuid, uuid);
drop function if exists public._conta_crm_hoy();
drop function if exists public._conta_crm_doc_puede_escribir(uuid);
drop function if exists public._conta_crm_doc_cliente_ok(uuid, uuid);
drop index if exists public.conta_crm_archivo_cliente_idx;
alter table public.conta_crm_archivo drop column if exists sustituido_por, drop column if exists archivado_por, drop column if exists archivado_at,
  drop column if exists origen_mensaje_id, drop column if exists origen, drop column if exists caduca_el, drop column if exists documento_requerido_id;
alter table public.conta_crm_archivo drop constraint if exists conta_crm_archivo_objeto_check;
alter table public.conta_crm_archivo add constraint conta_crm_archivo_objeto_check check (objeto in ('tarea', 'conversacion', 'registro', 'chat'));
drop table if exists public.conta_crm_documento_peticion;
drop table if exists public.conta_crm_documento_requerido;
-- Que no quede ninguna fila de conta_acceso_recurso de lo que ya no existe.
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
