-- supabase/migrations/20261223T1800_ukuwkh_modulos_indices_b1.sql
-- cambia: public.conta_estimacion_modulos_guardar · prueba: supabase/staging/sql/20261223_ukuwkh_modulos_indices_b1_prueba.sql
--
-- M131T (Autónomos; 23/12) · Con las tablas del 131 de los epígrafes que faltaban (849.5, 699, 691.2, 721.2, 673.2 y 642.1 a 4) hacen falta dos
-- datos-base que el 722 no pedía: si es una empresa de PEQUEÑA DIMENSIÓN (índice b.1) y la POBLACIÓN del municipio (b.1 y a.2, los autotaxis).
-- Orden HAC/1425/2025, Anexo II, instrucción 2.3. Las tablas van en _shared/estimacion/modulosTablas.ts; aquí, solo dónde se guardan los dos datos.
--
-- AÑADE dos columnas a conta_estimacion_modulos (vacías = «sin contestar»; hoy, 0 filas) y CAMBIA en caliente, misma firma (regla 2), por
-- sustitución de texto medido en producción el 23/12 y con respaldo, conta_estimacion_modulos_guardar (solo la usa la pantalla del 131). Quien no
-- mande los dos datos guarda lo mismo que hoy. Ninguna fila cambia. Nada en el camino del pedido. Va encima de M303S (1400): para deshacer
-- aquella, antes esta. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261223T1800_ukuwkh_modulos_indices_b1.down.sql

alter table public.conta_estimacion_modulos add column if not exists pequena_dimension boolean;
alter table public.conta_estimacion_modulos add column if not exists poblacion text
  check (poblacion is null or poblacion in ('hasta_2000', 'de_2001_a_5000', 'de_5001_a_10000', 'de_10001_a_50000', 'de_50001_a_100000', 'mas_de_100000'));
comment on column public.conta_estimacion_modulos.pequena_dimension is 'M131T · Índice b.1 de la Orden: persona física, un solo local y como mucho un vehículo de hasta 1.000 kg y dos asalariados. Nulo = sin contestar.';
comment on column public.conta_estimacion_modulos.poblacion is 'M131T · Población del municipio donde se ejerce (el mayor, si son varios): índices a.2 (autotaxis) y b.1.';

do $m$
declare
  v_firma text := 'public.conta_estimacion_modulos_guardar(uuid,jsonb)';
  v_def text := pg_get_functiondef(to_regprocedure('public.conta_estimacion_modulos_guardar(uuid,jsonb)'));
  v_cambios text[][] := array[
    array['v_red numeric; v_otr numeric;   -- M303S', 'v_red numeric; v_otr numeric;   -- M303S' || chr(10) || '  v_peq boolean; v_pob text;   -- M131T'],
    array['  v_act := (p_dato->>''actividad_id'')::uuid;',
          '  if coalesce(p_dato->>''pequena_dimension'', '''') not in ('''', ''true'', ''false'') then' || chr(10) ||
          '    raise exception ''«Pequeña dimensión» es sí o no.'' using errcode = ''22023''; end if;' || chr(10) ||
          '  if coalesce(p_dato->>''poblacion'', '''') not in ('''', ''hasta_2000'', ''de_2001_a_5000'', ''de_5001_a_10000'', ''de_10001_a_50000'', ''de_50001_a_100000'', ''mas_de_100000'') then' || chr(10) ||
          '    raise exception ''La población no es uno de los tramos de la Orden.'' using errcode = ''22023''; end if;' || chr(10) ||
          '  v_peq := nullif(p_dato->>''pequena_dimension'', '''')::boolean; v_pob := nullif(p_dato->>''poblacion'', '''');' || chr(10) ||
          '  v_act := (p_dato->>''actividad_id'')::uuid;'],
    array['reducciones_iva, cuotas_otros_paises, origen, cambiado_por_nombre)', 'reducciones_iva, cuotas_otros_paises, pequena_dimension, poblacion, origen, cambiado_por_nombre)'],
    array['v_red, v_otr, ''sumied''', 'v_red, v_otr, v_peq, v_pob, ''sumied'''],
    array['cuotas_otros_paises = excluded.cuotas_otros_paises,', 'cuotas_otros_paises = excluded.cuotas_otros_paises, pequena_dimension = excluded.pequena_dimension, poblacion = excluded.poblacion,']
  ];
  v_n int; i int;
begin
  if v_def is null then raise exception 'M131T: no está %.', v_firma; end if;
  if strpos(v_def, 'M131T') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(v_cambios, 1) loop
    v_n := (length(v_def) - length(replace(v_def, v_cambios[i][1], ''))) / length(v_cambios[i][1]);
    if v_n <> 1 then raise exception 'M131T: % no es la medida («%» sale % veces, y era 1): no se toca.', v_firma, v_cambios[i][1], v_n; end if;
    v_def := replace(v_def, v_cambios[i][1], v_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(v_firma, '20261223T1800_ukuwkh_modulos_indices_b1');
  execute v_def;
end $m$;
