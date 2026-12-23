-- supabase/vuelta-atras/20261223T1800_ukuwkh_modulos_indices_b1.down.sql
-- Vuelta atrás de M131T: conta_estimacion_modulos_guardar como estaba (del respaldo, byte a byte) y fuera las dos columnas. PARA sin tocar nada si
-- alguna fila ya las usa: borrarlas perdería un dato tecleado a mano.
-- sin prueba con datos: restaura del respaldo y _restaurar_funcion comprueba la huella.
do $$
declare v_n int := 0;
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'conta_estimacion_modulos' and column_name = 'pequena_dimension') then
    execute 'select count(*) from public.conta_estimacion_modulos where pequena_dimension is not null or poblacion is not null' into v_n;
  end if;
  if v_n > 0 then raise exception 'M131T: hay % filas de datos-base con pequeña dimensión o población puestas: no se deshace.', v_n; end if;
end $$;
select public._restaurar_funcion('public.conta_estimacion_modulos_guardar(uuid,jsonb)', '20261223T1800_ukuwkh_modulos_indices_b1');
alter table public.conta_estimacion_modulos drop column if exists pequena_dimension;
alter table public.conta_estimacion_modulos drop column if exists poblacion;
