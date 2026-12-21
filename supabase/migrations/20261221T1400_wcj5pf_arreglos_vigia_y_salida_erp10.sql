-- cambia: public.db_health_connection_guard · prueba: supabase/staging/sql/20261221_wcj5pf_memoria_base_prueba.sql
-- cambia: public.conta_erp10_emitidas_por_salir · prueba: supabase/staging/sql/20261221_wcj5pf_memoria_base_prueba.sql
--
-- supabase/migrations/20261221T1400_wcj5pf_arreglos_vigia_y_salida_erp10.sql
--
-- wcj5pf (Julio, 21/12) · Dos fallos que saltaban en bucle en los registros de la base el día que se quedó sin memoria
-- (21/12 13:16 Madrid). Medido en producción en solo lectura el 21/12 a las 13:50 (Madrid):
--   a. db_health_connection_guard: «aggregate functions are not allowed in GROUP BY» 115 veces desde las 07:00. El «quién
--      consume las conexiones» agrupaba por «group by 1», y la columna 1 es la frase con count(*) dentro. El fallo lo tapaba
--      su propio «exception when others» (un warning), así que el vigía de conexiones NO avisaba nunca. Se agrupa por el nombre
--      de la aplicación. md5 de pg_get_functiondef antes: d7de4fee….
--   b. conta_erp10_emitidas_por_salir: «column ci.operation_date does not exist» 383 veces desde las 07:00 (la pantalla de la
--      salida a ERP10 la pide cada minuto). La btgor2 (20261217T2100) puso «ci.operation_date» en la salida pero no añadió la
--      columna al CTE «ci». Se añade f.operation_date al CTE. md5 antes: 799bceba….
-- Los dos, misma firma (regla 2), por sustitución de texto medido (cada trozo, una vez exacta; si no, para) y con respaldo
-- (_respaldar_funcion) para la vuelta atrás. No cambia filas. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T1400_wcj5pf_arreglos_vigia_y_salida_erp10.down.sql

create or replace function pg_temp.wcj5pf_cambiar(p_firma text, p_de text, p_a text) returns void language plpgsql as $$
declare v_def text; v_n int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'wcj5pf: % no existe: no se toca.', p_firma; end if;
  if strpos(v_def, p_a) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
  if v_n <> 1 then raise exception 'wcj5pf: % no es la medida (% veces lo que se cambia, y era 1): no se toca.', p_firma, v_n; end if;
  perform public._respaldar_funcion(p_firma, '20261221T1400_wcj5pf_arreglos_vigia_y_salida_erp10');
  execute replace(v_def, p_de, p_a);
end $$;

-- a · El vigía de conexiones: agrupar por la aplicación, no por la frase que lleva el recuento.
select pg_temp.wcj5pf_cambiar('public.db_health_connection_guard()',
  'group by 1',
  'group by coalesce(nullif(application_name,''''),''(sin nombre)'') /* wcj5pf */');

-- b · La salida a ERP10: el CTE «ci» trae la fecha de operación que la salida ya usaba.
select pg_temp.wcj5pf_cambiar('public.conta_erp10_emitidas_por_salir(uuid,date)',
  'f.pdf_path, f.surcharge_amount, f.withholding_amount, f.series_code,',
  'f.pdf_path, f.surcharge_amount, f.withholding_amount, f.series_code, f.operation_date /* wcj5pf */,');
