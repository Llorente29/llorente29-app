-- supabase/vuelta-atras/20261212T1905_crm08_equipo.down.sql
--
-- CRM08 · Vuelta atrás de la 1905: quita la política de las fotos, las cuatro funciones, la tabla de departamentos y
-- las columnas nuevas de conta_crm_bitrix_usuario. Los usuarios copiados (nombre, correo, activo, emparejamiento) no
-- se tocan. Las fotos ya bajadas se quedan en el bucket (privado, sin política que las lea): se borran desde el panel
-- si hace falta. Antes, la función conta-crm-bitrix-copia tiene que volver a la versión sin CRM08 (si no, cada pasada
-- apuntará el aviso de que falta conta_crm_bitrix_equipo; la copia sigue).
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists conta_crm_equipo_leer on storage.objects';
  end if;
end $$;
drop function if exists public.conta_crm_equipo(uuid);
drop function if exists public.conta_crm_bitrix_foto_guardada(uuid, text, text, text);
drop function if exists public.conta_crm_bitrix_fotos_pendientes(uuid, int);
drop function if exists public.conta_crm_bitrix_equipo(uuid, jsonb, jsonb);
drop table if exists public.conta_crm_bitrix_departamento;
alter table public.conta_crm_bitrix_usuario
  drop column if exists cargo, drop column if exists departamentos, drop column if exists telefono, drop column if exists movil,
  drop column if exists tipo, drop column if exists ultima_conexion, drop column if exists foto, drop column if exists foto_ruta,
  drop column if exists foto_leida, drop column if exists foto_fallo_at;
