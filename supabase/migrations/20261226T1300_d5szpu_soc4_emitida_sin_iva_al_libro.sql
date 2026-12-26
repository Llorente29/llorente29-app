-- supabase/migrations/20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro.sql
-- cambia: public._conta_traer_tipo_iva(jsonb,jsonb,jsonb) · prueba: supabase/staging/sql/20261226_d5szpu_soc4_emitida_sin_iva_prueba.sql
--
-- SOC4 · UNA EMITIDA SIN I.V.A. TRAÍDA DE ERP10 VA AL LIBRO DE EMITIDAS.
-- En ERP10 está en el libro con su base. Al traerla, Sumied solo miraba el apunte de I.V.A. (la 477), que en ella no hay: se quedaba fuera, y el cuadre de cada
-- noche la daba por distinta. Ahora el programa (paraLaBase.ts, ventaSinIva) marca su línea de venta con su base, y aquí se le pone el tipo «Exento o 0 %», como se
-- hizo a mano con las 28 de QBO (20261223T0910). No cambia ni una cuota: en el 303 no suma en ninguna casilla de I.V.A. devengado.
-- Solo si el programa lo dice (`exento`). Todo lo demás, como hasta ahora. No toca filas.
-- Vuelta atrás: supabase/vuelta-atras/20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro.down.sql

do $$
declare
  f constant text := 'public._conta_traer_tipo_iva(jsonb,jsonb,jsonb)'; v_def text := pg_get_functiondef(f::regprocedure);
  viejo constant text := E'begin\n  if p_iva->>''libro'' = ''received'' then\n';
  nuevo constant text := E'begin\n  -- SOC4 · La emitida sin I.V.A., en su línea de venta.\n  if p_iva->>''libro'' = ''issued'' and (p_iva->>''exento'')::boolean and (p_iva->>''tipo'')::numeric = 0 then\n'
    || E'    select r.id into v_id from public.tax_rate r where r.is_system and r.valid_to is null and r.code = ''exento'' and r.treatment = ''exempt'';\n    return v_id;\n  end if;\n'
    || E'  if p_iva->>''libro'' = ''received'' then\n';
begin
  if strpos(v_def, nuevo) > 0 then return; end if;   -- ya pasó
  if (length(v_def) - length(replace(v_def, viejo, ''))) / length(viejo) <> 1 then raise exception 'SOC4: % no es la medida: no se toca.', f; end if;
  perform public._respaldar_funcion(f, '20261226T1300_d5szpu_soc4_emitida_sin_iva_al_libro');
  execute replace(v_def, viejo, nuevo);
end $$;
