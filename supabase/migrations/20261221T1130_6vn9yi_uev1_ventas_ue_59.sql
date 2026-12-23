-- supabase/migrations/20261221T1130_6vn9yi_uev1_ventas_ue_59.sql
-- cambia: public.conta_estimacion_traer_erp10_ingresos · prueba: supabase/staging/sql/20261221_6vn9yi_uev1_ventas_ue_59_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261221_6vn9yi_uev1_ventas_ue_59_prueba.sql
--
-- UEV1 · LAS VENTAS A LA UE DE UN AUTÓNOMO TRAÍDO DE ERP10, EN LA [59] (REGLA 1: como ERP10). Medido el 21/12 con la sonda de solo
-- lectura `que=uev` (run 50783390904) en los 5 autónomos que el semáforo daba en rojo por «Ventas en la UE»:
--   · ERP10 marca la venta a un cliente de otro país de la UE con su TipoFactura 5 (16 emitidas: servicios de transporte y mensajería a
--     Alemania, Bélgica y Dinamarca, 15 al 0 % y sin cuota; una al 21 % con cuota);
--   · Sumied no guardaba el TipoFactura de la emitida traída y la llevaba, por su 0 %, a la [150] (CUA1).
-- Ahora:
--   a) conta_estimacion_emitida.tipo_factura_erp10 (añade, nulo): el TipoFactura de ERP10, que guarda el traer (la API ya lo lee);
--   b) conta_estimacion_traer_erp10_ingresos lo guarda (`tipo_factura` de cada emitida; sin él, nulo, como hasta hoy);
--   c) conta_impuesto_303_apuntes: el tramo de una emitida traída con TipoFactura 5, a un NIF-IVA con prefijo de otro país (no ES), al
--      0 % y sin cuota, va como entrega/servicio intracomunitario exento (exempt_cause E5 → [59], país de las dos letras del NIF). Con
--      cuota, sin ese prefijo o sin TipoFactura 5, como siempre (revisión Opus: sin NIF-IVA no hay 349, no se calla en la [59]).
--
-- Cambia en caliente dos funciones (misma firma, por sustitución de texto medido el 21/12, con respaldo) y añade una columna. Sin filas.
-- Nada en el camino del pedido. Se puede pasar dos veces (si ya lleva «UEV1», no se toca).
-- Vuelta atrás: supabase/vuelta-atras/20261221T1130_6vn9yi_uev1_ventas_ue_59.down.sql

alter table public.conta_estimacion_emitida add column if not exists tipo_factura_erp10 smallint;
comment on column public.conta_estimacion_emitida.tipo_factura_erp10 is
  'UEV1 · El TipoFactura de ERP10 de la emitida traída (1 normal, 5 intracomunitaria…). Nulo si se trajo antes del 21/12/2026 o del fichero.';

create or replace function pg_temp.uev1_cambiar(p_firma text, p_cambios text[][])
returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'UEV1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'UEV1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261221T1130_6vn9yi_uev1_ventas_ue_59');
  execute v_def;
end $$;

-- b · el traer guarda el TipoFactura de la emitida
select pg_temp.uev1_cambiar('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['cobro_fecha, cobro_importe, cobro_datos, creado_por, creado_por_nombre, suplido)',
        'cobro_fecha, cobro_importe, cobro_datos, creado_por, creado_por_nombre, suplido, tipo_factura_erp10)  -- UEV1', '1'],
  array['auth.uid(), coalesce(v_quien, ''ERP10''), nullif(v_supl, 0))',
        'auth.uid(), coalesce(v_quien, ''ERP10''), nullif(v_supl, 0),' || chr(10) ||
        '        case when coalesce(r->>''tipo_factura'', '''') ~ ''^[0-9]{1,3}$'' then (r->>''tipo_factura'')::smallint end)', '1']
]);

-- c · el 303: la venta a la UE (TipoFactura 5, al 0 % y sin cuota) en la [59]
select pg_temp.uev1_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['''counterpart_tax_id'', e.cliente_nif, ''counterpart_name'', e.cliente_nombre, ''counterpart_country'', ''ES'',',
        '''counterpart_tax_id'', e.cliente_nif, ''counterpart_name'', e.cliente_nombre,' || chr(10) ||
        '           -- UEV1 · Venta a la UE (TipoFactura 5 de ERP10, al 0 % y sin cuota): exenta, a la [59], con el país de las dos letras del NIF.' || chr(10) ||
        '           ''counterpart_country'', case when e.tipo_factura_erp10 = 5 and upper(left(e.cliente_nif, 2)) ~ ''^[A-Z]{2}$'' and upper(left(e.cliente_nif, 2)) <> ''ES''' || chr(10) ||
        '                                     and coalesce((t.x ->> ''cuota'')::numeric, 0) = 0 and coalesce((t.x ->> ''pct'')::numeric, 0) = 0' || chr(10) ||
        '                                      then upper(left(e.cliente_nif, 2)) else ''ES'' end,' || chr(10) ||
        '           ''exempt_cause'', case when e.tipo_factura_erp10 = 5 and upper(left(e.cliente_nif, 2)) ~ ''^[A-Z]{2}$'' and upper(left(e.cliente_nif, 2)) <> ''ES''' || chr(10) ||
        '                                     and coalesce((t.x ->> ''cuota'')::numeric, 0) = 0 and coalesce((t.x ->> ''pct'')::numeric, 0) = 0 then ''E5'' end,', '1'],
  array['''qualification'', ''S1'',  /* CUA1: también al 0 %, que ERP10 lleva a la [150] */',
        '''qualification'', case when e.tipo_factura_erp10 = 5 and upper(left(e.cliente_nif, 2)) ~ ''^[A-Z]{2}$'' and upper(left(e.cliente_nif, 2)) <> ''ES''' || chr(10) ||
        '                                     and coalesce((t.x ->> ''cuota'')::numeric, 0) = 0 and coalesce((t.x ->> ''pct'')::numeric, 0) = 0 then null else ''S1'' end,  /* CUA1: también al 0 %, que ERP10 lleva a la [150]; UEV1: salvo la venta a la UE */', '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'UEV1') = 0
     or strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'UEV1') = 0 then
    raise exception 'UEV1: alguna función no ha quedado cambiada.';
  end if;
end $$;
