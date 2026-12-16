-- supabase/vuelta-atras/20261217T1110_m130d_documento_oficial.down.sql
--
-- M130d · Vuelta atrás de la 1110: fuera la función y las seis columnas del PDF oficial. Los PDF ya subidos se quedan
-- en conta-documentos (carpeta <cuenta>/modelos/): son ficheros, se borran a mano si hace falta.
drop function if exists public.conta_modelo_documento_guardar(uuid, text, integer, integer, text, text, text, integer);
alter table public.conta_modelo_fraccionado
  drop column if exists documento_ruta,
  drop column if exists documento_nombre,
  drop column if exists documento_sha256,
  drop column if exists documento_bytes,
  drop column if exists documento_subido_en,
  drop column if exists documento_subido_por_nombre;
