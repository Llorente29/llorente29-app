-- supabase/vuelta-atras/20261227T1300_sywlkz_nom1b_conceptos.down.sql
-- Vuelta atrás de la NOM1b: fuera el juego de base, las versiones, sus funciones y los límites exentos. lab_concepto (lo traído de Cegid) se queda como estaba.
-- Si alguien ya ha guardado un concepto a mano, PARA: eso es trabajo suyo y no está en ningún otro sitio.
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_concepto_version') is not null then
    if exists (select 1 from public.lab_concepto_version where guardado_por is not null) then
      raise exception 'NOM1b: ya hay conceptos guardados por una persona. No se quitan las tablas.';
    end if;
  end if;
end $$;
drop function if exists public.lab_concepto_proponer(), public.lab_concepto_guardar(jsonb), public.lab_concepto_en(date), public._lab_concepto_proponer(uuid),
  public._lab_concepto_propuesta(text, text, text), public._lab_concepto_puede(uuid, int), public._lab_concepto_problemas(uuid, date), public._lab_concepto_resolver(uuid, date),
  public._lab_formula_usa_dias(text), public._lab_formula_error(text);
drop table if exists public.lab_concepto_version;
drop table if exists public.lab_concepto_base;
-- Justo las once que puso, por clave, ámbito y fecha.
delete from public.lab_regla r using (values
  ('exento_dieta', '{"pais": "espana", "pernocta": true}', date '2023-01-01'), ('exento_dieta', '{"pais": "extranjero", "pernocta": true}', '2023-01-01'),
  ('exento_dieta', '{"pais": "espana", "pernocta": false}', '2023-01-01'), ('exento_dieta', '{"pais": "extranjero", "pernocta": false}', '2023-01-01'),
  ('exento_kilometro', '{}', '2023-01-01'), ('exento_kilometro', '{}', '2023-07-17'), ('exento_comida', '{}', '2023-01-01'),
  ('exento_seguro_medico', '{}', '2023-01-01'), ('exento_seguro_medico', '{"discapacidad": true}', '2023-01-01'),
  ('exento_indemnizacion', '{}', '2023-01-01'), ('retencion_atrasos', '{}', '2023-01-01')) v(clave, ambito, desde)
 where r.clave = v.clave and r.ambito = v.ambito::jsonb and r.desde = v.desde and r.consultado = date '2026-12-27';
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
