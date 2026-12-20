-- supabase/vuelta-atras/20261220T0030_itr2iu_tar1_punto_datos.down.sql
-- TAR1 · Quita las cinco columnas nuevas de conta_crm_tarea_punto (solo las llena la migración de datos 20261220T0040).
set local lock_timeout = '20s';
alter table public.conta_crm_tarea_punto drop constraint if exists conta_crm_tarea_punto_donde_ruta_chk;
alter table public.conta_crm_tarea_punto
  drop column if exists donde_texto, drop column if exists donde_ruta, drop column if exists rojo_si,
  drop column if exists quien_texto, drop column if exists a_clientes;
