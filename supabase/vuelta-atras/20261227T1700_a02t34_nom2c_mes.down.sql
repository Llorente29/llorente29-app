-- supabase/vuelta-atras/20261227T1700_a02t34_nom2c_mes.down.sql
-- Vuelta atrás de la NOM2c: fuera las nóminas calculadas, la actividad de cada cuenta, sus funciones y su regla de acceso. Lo que había antes no lo tocó, y así se queda.
-- En lab_cambio se quedan las filas del historial (nom_mes, lab_actividad): dicen quién hizo qué.
-- Un borrador se vuelve a calcular. PARA si hay algo que no está en ningún otro sitio: un mes revisado o aprobado, una empresa encendida o una actividad guardada por una persona.
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.nom_mes') is not null then
    if exists (select 1 from public.nom_mes where estado <> 'borrador') then raise exception 'NOM2c: hay nóminas revisadas o aprobadas. No se quitan las tablas.'; end if;
    if exists (select 1 from public.nom_empresa where oficial_desde is not null) then raise exception 'NOM2c: hay empresas con las nóminas de Sumied encendidas. No se quitan las tablas.'; end if;
    if exists (select 1 from public.lab_actividad) then raise exception 'NOM2c: hay actividades guardadas por una persona. No se quitan las tablas.'; end if;
  end if;
end $$;
drop table if exists public.nom_cuota, public.nom_linea, public.nom_recibo, public.nom_mes, public.nom_empresa, public.lab_actividad;
drop function if exists public.nom_mes_estado(uuid, int, int, text), public.nom_mes_ver(uuid, int, int), public._nom_mes_filas(uuid, uuid, int, int),
  public._nom_guardar(uuid, uuid, int, int, uuid, text, uuid[], jsonb), public._nom_entrada(uuid, uuid, int, int, uuid[]), public._nom_huella_reglas(date), public._nom_motor(), public._nom_conceptos(uuid, date),
  public._nom_personas(uuid, uuid, int, int, uuid[]), public._nom_festivos(uuid, uuid, int, int), public.lab_actividad_guardar(uuid, text, text, text, date), public._nom_cuenta(text),
  public._nom_mes_estado_ok(), public._nom_solo_borrador(), public.nom_puedo_calcular(uuid), public._nom_puede(uuid, uuid, int);
delete from public.conta_acceso_regla where orden = 31 and tipo = 'ambos' and patron = '^nom_[a-z0-9_]+$';
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
