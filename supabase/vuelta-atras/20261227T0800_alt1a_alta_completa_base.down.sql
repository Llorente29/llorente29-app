-- supabase/vuelta-atras/20261227T0800_alt1a_alta_completa_base.down.sql
-- Vuelta atrás de la ALT1a: fuera las funciones y la tabla de reglas. NO borra a nadie que ya se haya dado de alta con lab_alta_guardar
-- (esas fichas, contratos y líneas de lab_cambio son datos y se quedan). Si NOM1a ya usa lab_regla, PARA: la tabla ya no es solo de ALT1a.
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_regla') is not null and exists (select 1 from public.lab_regla where estado <> 'sin_contrastar' or clave not in (
       'alta_ss_anticipacion_max_dias', 'sepe_comunicacion_dias_habiles', 'temporal_produccion_max_meses', 'temporal_previsible_max_dias_anio',
       'formativo_min_meses', 'formativo_max_meses', 'prueba_max_meses', 'prueba_temporal_max_meses', 'baja_ss_plazo_dias_naturales', 'preaviso_fin_contrato_dias')) then
    raise exception 'ALT1a: lab_regla ya tiene reglas de otros pasos (NOM1a) o reglas contrastadas. No se quita la tabla.';
  end if;
end $$;
drop function if exists public.lab_alta_guardar(jsonb), public.lab_alta_falta(uuid), public._lab_alta_puede(uuid, int), public._lab_alta_falta_de(uuid),
  public._lab_nif_valido(text), public._lab_fecha_iso(text), public._lab_num_finito(text), public._lab_regla_valor(text, jsonb, date), public.lab_regla_en(date);
drop table if exists public.lab_regla;
drop function if exists public._lab_regla_sin_solape();
