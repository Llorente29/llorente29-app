-- supabase/migrations/20261223T2210_5mwsfb_traer_suplido_que_no_computa.sql
-- cambia: public.conta_estimacion_traer_erp10_ingresos · prueba: supabase/staging/sql/20261223_5mwsfb_suplido_que_no_computa_prueba.sql
--
-- DIF10 · EL SUPLIDO QUE ERP10 LLEVA EN UN GRUPO QUE NO COMPUTA (REGLA 1: Sumied, como ERP10). Medido en producción y en ERP10 el 23/12:
-- hay empresas que en ERP10 apuntan el suplido de sus emitidas en el grupo de ingresos 10 «SUPLIDOS», que ERP10 no lleva a la 01 del 130. El
-- catálogo de Sumied es el oficial (01…09), así que esas facturas no entraban al traerlas (43 de un cliente). Ahora la función de Deno quita ese
-- grupo, manda el suplido y dice que no computa; aquí se guarda. El suplido de siempre (en el 07 o el 08) sigue contando en la 01, como en ERP10.
--
-- CAMBIA en caliente una función, misma firma (regla 2), por sustitución de texto medido (cada trozo, una vez exacta; si no, para) y con
-- respaldo. Va detrás de la 2200, que añade la columna. Ninguna factura se mueve aquí. Nada en el camino del pedido. Se puede pasar dos veces
-- (marca «DIF10»).
-- Vuelta atrás: supabase/vuelta-atras/20261223T2210_5mwsfb_traer_suplido_que_no_computa.down.sql

do $mig$
declare
  k_firma constant text := 'public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)';
  k_cambios constant text[][] := array[
    array['creado_por, creado_por_nombre, suplido, tipo_factura_erp10)  -- UEV1' || chr(10),
          'creado_por, creado_por_nombre, suplido, tipo_factura_erp10, suplido_no_computa)  -- UEV1, DIF10' || chr(10)],
    array['then (r->>''tipo_factura'')::smallint end)' || chr(10),
          'then (r->>''tipo_factura'')::smallint end,' || chr(10) || '        v_supl <> 0 and coalesce((r->>''suplido_no_computa'')::boolean, false))' || chr(10)]
  ];
  v_def text := pg_get_functiondef(to_regprocedure(k_firma)); v_n int; i int;
begin
  if v_def is null then raise exception 'DIF10: no está %.', k_firma; end if;
  if strpos(v_def, 'DIF10') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(k_cambios, 1) loop
    v_n := (length(v_def) - length(replace(v_def, k_cambios[i][1], ''))) / length(k_cambios[i][1]);
    if v_n <> 1 then raise exception 'DIF10: % no es la medida («%» sale % veces, y era 1): no se toca.', k_firma, k_cambios[i][1], v_n; end if;
    v_def := replace(v_def, k_cambios[i][1], k_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(k_firma, '20261223T2210_5mwsfb_traer_suplido_que_no_computa');
  execute v_def;
end $mig$;
