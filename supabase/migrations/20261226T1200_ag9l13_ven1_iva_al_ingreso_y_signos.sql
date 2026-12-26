-- supabase/migrations/20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261226_ag9l13_ven1_iva_al_ingreso_y_signos_prueba.sql
-- cambia: public.conta_estimacion_traer_erp10_ingresos · prueba: supabase/staging/sql/20261226_ag9l13_ven1_iva_al_ingreso_y_signos_prueba.sql
-- cambia: public._conta_alt8_corregir_recibida · prueba: supabase/staging/sql/20261226_ag9l13_ven1_iva_al_ingreso_y_signos_prueba.sql
--
-- VEN1 · DOS COSAS QUE SUMIED COPIABA MAL DE ERP10 (REGLA 1). Medido el 26/12 en producción y en ERP10 (sonda com1 «ventas», solo recuentos).
--   1. LA VENTA DE QUIEN NO DEDUCE. ERP10 la reparte en su grupo (justo la base) y el 06 «IVA devengado» (justo sus cuotas), y cuenta los dos como
--      ingreso (el 06 no lleva la marca «no deducible» en ninguna de las 14 empresas miradas). Los grupos suman base + I.V.A., y el control del GRP1
--      la dejaba fuera: la n.º 27 de 2026 del 1522. Es la pareja del COM1 (compras, grupo 19). La lectura (erp10IngresosTraer.ts) saca el 06 del
--      reparto y lo manda aparte, «iva_ingreso»; aquí se guarda con la emitida. Lo que no cuadre al céntimo sigue sin entrar. El 303 no cambia.
--   2. EL SIGNO DE LA CUOTA DE UNA RECIBIDA. La traída guardaba la base, la cuota y el recargo de la factura en valor absoluto. En una con tramos de
--      signo contrario (base 84,85, cuota −2,72, total 82,13: la n.º 270 de 2026 del 1437) la cuota quedaba en +2,72 y el 303 deducía 5,44 € de más.
--      Desde esta van con su signo respecto del total, como ya iban sus tramos (ALT8). En las demás es el mismo número que antes.
--
-- AÑADE: la columna iva_ingreso a conta_estimacion_emitida (vacía en todas).
-- CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido en producción (cada trozo, una vez exacta; si no, para) y con respaldo
-- (_respaldar_funcion), las tres funciones de arriba.
-- DATOS: una fila de catálogo (conta_grupo_estimacion, ingresos 06: computa en la 01). Hoy no lo usa ninguna venta ni ningún otro ingreso de Sumied, y
-- se comprueba. Ni una factura: la corrección de la 270 va en la 1210. Nada en el camino del pedido.
-- autorizo: 20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos.sql (Julio, 26/12 7:58: «no se pueden quedar pendientes»; 19/12 17:58: los hilos aplican solos).
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos.down.sql

-- 1 · La columna ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_emitida add column if not exists iva_ingreso numeric(14,2);
comment on column public.conta_estimacion_emitida.iva_ingreso is
  'VEN1 · El I.V.A. (y el recargo) de la emitida, si ERP10 lo cuenta además como ingreso en el grupo 06 (quien no deduce). Va a la 01 del 130 y a la Renta (0176). null = no cuenta.';

-- 2 · Las funciones ───────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.ven1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'VEN1: no está %.', p_firma; end if;
  if strpos(v_def, 'VEN1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> 1 then raise exception 'VEN1: % no es la medida («%» sale % veces, y era 1): no se toca.', p_firma, p_cambios[i][1], v_n; end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261226T1200_ag9l13_ven1_iva_al_ingreso_y_signos');
  execute v_def;
end $$;

-- 2a · Las emitidas: el I.V.A. que cuenta como ingreso.
select pg_temp.ven1_cambiar('public.conta_estimacion_traer_erp10_ingresos(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['tipo_factura_erp10, suplido_no_computa)  -- UEV1, DIF10', 'tipo_factura_erp10, suplido_no_computa, iva_ingreso)  -- UEV1, DIF10, VEN1'],
  array['v_supl <> 0 and coalesce((r->>''suplido_no_computa'')::boolean, false))',
        'v_supl <> 0 and coalesce((r->>''suplido_no_computa'')::boolean, false),' || chr(10) ||
        '        case when (r->>''iva_ingreso'') ~ ''^-?[0-9]{1,11}(\.[0-9]{1,2})?$'' then (r->>''iva_ingreso'')::numeric end)']
]);

-- 2b · Las recibidas: la base, la cuota y el recargo, con su signo respecto del total.
select pg_temp.ven1_cambiar('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['        abs((select coalesce(sum((x->>''base'')::numeric), 0) from jsonb_array_elements(coalesce(r->''tramos'', ''[]''::jsonb)) x)),' || chr(10) ||
        '        abs((select coalesce(sum((x->>''cuota'')::numeric), 0) from jsonb_array_elements(coalesce(r->''tramos'', ''[]''::jsonb)) x)),' || chr(10) ||
        '        nullif(abs(coalesce(nullif(r->>''recargo'', '''')::numeric, 0)), 0), abs(v_total)',
        '        -- VEN1 · con su signo respecto del total, como sus tramos (ALT8): en una con descuentos, la cuota puede ir al revés que la factura.' || chr(10) ||
        '        case when v_total < 0 then -1 else 1 end * (select coalesce(sum((x->>''base'')::numeric), 0) from jsonb_array_elements(coalesce(r->''tramos'', ''[]''::jsonb)) x),' || chr(10) ||
        '        case when v_total < 0 then -1 else 1 end * (select coalesce(sum((x->>''cuota'')::numeric), 0) from jsonb_array_elements(coalesce(r->''tramos'', ''[]''::jsonb)) x),' || chr(10) ||
        '        nullif(case when v_total < 0 then -1 else 1 end * coalesce(nullif(r->>''recargo'', '''')::numeric, 0), 0), abs(v_total)']
]);

-- 2c · Al volver a traer una, «es la misma factura» se mira sin signo, como antes: ahora lo guardado puede llevarlo.
select pg_temp.ven1_cambiar('public._conta_alt8_corregir_recibida(uuid,uuid,jsonb)', array[
  array['round(abs(v_base) * 100) <> round(coalesce(si.tax_base_total, 0) * 100)', 'round(abs(v_base) * 100) <> round(abs(coalesce(si.tax_base_total, 0)) * 100) /* VEN1 */'],
  array['round(abs(v_cuota) * 100) <> round(coalesce(si.tax_total, 0) * 100)', 'round(abs(v_cuota) * 100) <> round(abs(coalesce(si.tax_total, 0)) * 100)']
]);

-- 3 · El catálogo: el 06 de ingresos computa en la 01, como en ERP10 ─────────────────────────────────────────────────────────
do $$ begin
  if exists (select 1 from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = '06' and (casilla_130 is distinct from '01' or no_computa))
     and (exists (select 1 from public.conta_estimacion_emitida where grupo = '06')
          or exists (select 1 from public.conta_estimacion_grupo where documento <> 'recibida' and grupo = '06')
          or exists (select 1 from public.conta_estimacion_linea l where l.grupo = '06' and (l.emitida_id is not null
                       or exists (select 1 from public.conta_estimacion_grupo g where g.id = l.grupo_id and g.documento <> 'recibida')))
          or exists (select 1 from public.conta_otro_movimiento_linea l join public.conta_otro_movimiento m on m.id = l.movimiento_id where m.tipo = 'ingreso' and l.grupo = '06')) then
    raise exception 'VEN1: ya hay ventas u otros ingresos en el grupo 06: cambiarían su 130. No se toca.';
  end if;
end $$;
update public.conta_grupo_estimacion set casilla_130 = '01', no_computa = false
 where tipo = 'ingresos' and codigo = '06' and (casilla_130 is distinct from '01' or no_computa);
do $$ begin
  if (select count(*) from public.conta_grupo_estimacion where tipo = 'ingresos' and codigo = '06' and casilla_130 = '01' and not no_computa) <> 1 then
    raise exception 'VEN1: el grupo 06 de ingresos no ha quedado en la 01.';
  end if;
end $$;
