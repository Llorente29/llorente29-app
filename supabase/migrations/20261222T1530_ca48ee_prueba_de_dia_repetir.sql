-- supabase/migrations/20261222T1530_ca48ee_prueba_de_dia_repetir.sql
-- cambia: public.conta_alta_bloque_prueba_dia_vuelta · prueba: supabase/staging/sql/20261222_ca48ee_prueba_de_dia_repetir_prueba.sql
-- cambia: public.conta_alta_bloque_prueba_dia · prueba: supabase/staging/sql/20261222_ca48ee_prueba_de_dia_repetir_prueba.sql
--
-- La prueba de día (1400) se paró a los 10 minutos, el 22/12 a las 14:09: tres autónomos tuvieron un rechazo pasajero de ERP10 (erp10_5xx). Son
-- de los que da a ratos, también de noche, y el alta los reintenta hasta tres veces. El freno los contaba como fallos; los usuarios no
-- notaron nada (244 ms de media antes y durante). Ahora el freno cuenta los que fallan del todo (3) y, de los pasajeros, 8 a la vez.
-- Los otros frenos siguen igual. La prueba se vuelve a abrir una vez: 4 minutos de medir y 90 de subida. En ERP10 solo se lee.
-- Vuelta atrás: supabase/vuelta-atras/20261222T1530_ca48ee_prueba_de_dia_repetir.down.sql
do $$
declare
  v_firma constant text := 'public.conta_alta_bloque_prueba_dia_vuelta()';
  v_de constant text := 'count(*) filter (where i.causa in (''erp10_tarde'', ''erp10_5xx'', ''erp10_claves'', ''base_caida'', ''cortada''))';
  v_a constant text := 'count(*) filter (where i.estado = ''fallo'' and i.causa in (''erp10_tarde'', ''erp10_5xx'', ''erp10_claves'', ''base_caida'', ''cortada''))' || chr(10)
    || '           + case when count(*) filter (where i.estado = ''pendiente'' and i.causa in (''erp10_tarde'', ''erp10_5xx'', ''base_caida'', ''cortada'')) >= 8 then 3 else 0 end';
  v_def text := pg_get_functiondef(to_regprocedure(v_firma));
begin
  if v_def is null then raise exception 'Repetir la prueba: no está la 1400.'; end if;
  if strpos(v_def, '>= 8 then 3') > 0 then return; end if;   -- ya pasó: ni la función ni la ventana se tocan otra vez
  if strpos(v_def, v_de) = 0 then raise exception 'Repetir la prueba: la función no es la de la 1400; no se toca.'; end if;
  perform public._respaldar_funcion(v_firma, '20261222T1530_ca48ee_prueba_de_dia_repetir');
  execute replace(v_def, v_de, v_a);
  update public.conta_alta_bloque_prueba_dia
     set antes_desde = now(), desde = now() + interval '4 minutes', hasta = now() + interval '94 minutes', parada_en = null, parada_motivo = null
   where id = 1;
end $$;
