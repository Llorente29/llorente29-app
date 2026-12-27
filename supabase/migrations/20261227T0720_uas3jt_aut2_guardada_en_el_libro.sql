-- supabase/migrations/20261227T0720_uas3jt_aut2_guardada_en_el_libro.sql
-- cambia: public.conta_documentos_recibidos · prueba: supabase/staging/sql/20261227_uas3jt_aut2_guardada_en_el_libro_prueba.sql
--
-- AUT2 · LA FACTURA RECIBIDA QUE YA ESTÁ EN EL LIBRO DE GASTOS DEJA DE SALIR COMO PENDIENTE (Julio, 27/12: «Sí, hazlo»).
-- Un autónomo en estimación no hace asientos: su factura está hecha cuando se guarda en su libro (conta_estimacion_grupo). Pero
-- conta_documentos_recibidos solo daba por «apuntada» la que tiene un asiento validado, así que las guardadas seguían «para mirar» o «por aclarar»
-- en el menú, en «Hoy», en «Revisar» y en conta_pendientes, que cuentan con esta función.
--
-- MEDIDO en producción el 27/12: de las 18.635 facturas en la cola de los autónomos, 18.550 ya estaban en su libro; ninguna con asiento validado.
--
-- Cambia una sola línea de decisión, y solo en las empresas en estimación. Las sociedades y los autónomos en plan general, igual. Ninguna fila cambia.
-- Vuelta atrás: supabase/vuelta-atras/20261227T0720_uas3jt_aut2_guardada_en_el_libro.down.sql
set local lock_timeout = '10s';

do $$
declare
  c_firma constant text := 'public.conta_documentos_recibidos(uuid,date,date)';
  c_declara constant text := '  v_correo record;' || chr(10);
  c_antes constant text := '                     when f.asiento->>''estado'' = ''validado'' then ''apuntada''' || chr(10);
  v_def text := pg_get_functiondef(to_regprocedure(c_firma));
  v_n int; v_t text;
begin
  if v_def is null then raise exception 'AUT2: no está %.', c_firma; end if;
  if strpos(v_def, 'AUT2') > 0 then return; end if;   -- ya pasó
  foreach v_t in array array[c_declara, c_antes] loop
    v_n := (length(v_def) - length(replace(v_def, v_t, ''))) / length(v_t);
    if v_n <> 1 then raise exception 'AUT2: % no es la medida («%» sale % veces): no se toca.', c_firma, btrim(v_t), v_n; end if;
  end loop;
  perform public._respaldar_funcion(c_firma, '20261227T0720_uas3jt_aut2_guardada_en_el_libro');
  v_def := replace(v_def, c_declara, c_declara || '  v_libros boolean := public._conta_303_estimacion(p_company);  -- AUT2 · lleva libros, no asientos' || chr(10));
  v_def := replace(v_def, c_antes, c_antes
    || '                     when v_libros and exists (select 1 from public.conta_estimacion_grupo lg where lg.documento = ''recibida'' and lg.documento_id = f.id'
    || ' and lg.company_id = p_company) then ''apuntada''  -- AUT2 · guardada en su libro' || chr(10));
  execute v_def;
end $$;
