-- supabase/vuelta-atras/20261217T0200_e5e2_asignacion_pantalla.down.sql
--
-- Vuelta atrás de la 0200 (E5e parte 2): el 303 vuelve a la serie 4 y el alta de la 555 a company_account_add (el mismo
-- trozo, al revés; quedan con el cuerpo de la 0100); las cuatro funciones de la 0100 vuelven a su texto de la 0100
-- (del respaldo, byte a byte) y fuera las nuevas. La serie y la base de suplidos guardadas se vacían (la tabla vuelve a como la
-- dejó la 0100). Lo cambiado desde la pantalla en su sitio de siempre (el enlace de un tipo de retención o de IVA, el
-- modelo de una 4751) se queda: es el mismo dato que se cambia en Definiciones. No toca ningún asiento ni ninguna factura.

do $do$
declare
  v_def text := pg_get_functiondef('public.conta_impuesto_303_contabilizar(uuid)'::regprocedure);
  v_viejo text := $viejo$'series', 4, 'concepto', v_concepto, 'source_type', 'vat_settlement'$viejo$;
  v_nuevo text := $nuevo$'series', public.conta_serie_asignada(r.company_id), 'concepto', v_concepto, 'source_type', 'vat_settlement'$nuevo$;
begin
  if strpos(v_def, 'conta_serie_asignada') = 0 then return; end if;   -- ya devuelta
  if (length(v_def) - length(replace(v_def, v_nuevo, ''))) / length(v_nuevo) <> 1 then
    raise exception 'E5e2 vuelta atrás: conta_impuesto_303_contabilizar no es la de la E5e2: no se toca.';
  end if;
  execute replace(v_def, v_nuevo, v_viejo);
end $do$;

do $do$
declare
  v_def text := pg_get_functiondef('public._conta_qbo_cuenta_555(uuid,text,uuid,boolean,text)'::regprocedure);
  v_viejo text := $viejo$v_r := public.company_account_add(p_company, '555', 'Suplidos ' || v_t, null, null, null, p_quien, 'manual');$viejo$;
  v_nuevo text := $nuevo$v_r := public._conta_suplido_cuenta_nueva(p_company, 'Suplidos ' || v_t, p_quien);  -- E5e2: desde la base de Parámetros$nuevo$;
begin
  if strpos(v_def, '_conta_suplido_cuenta_nueva') = 0 then return; end if;   -- ya devuelta
  if (length(v_def) - length(replace(v_def, v_nuevo, ''))) / length(v_nuevo) <> 1 then
    raise exception 'E5e2 vuelta atrás: _conta_qbo_cuenta_555 no es la de la E5e2: no se toca.';
  end if;
  execute replace(v_def, v_nuevo, v_viejo);
end $do$;

update public.conta_asignacion_cuenta set serie = null where clave = 'auto_serie';
update public.conta_asignacion_cuenta set subcuenta = null where clave = 'suplidos';

-- Las cuatro de la 0100, del respaldo que guardó la 0200 (byte a byte, con su huella).
select public._restaurar_funcion('public._conta_asignacion_casillas()', '20261217T0200_e5e2_asignacion_pantalla');
select public._restaurar_funcion('public.conta_cuenta_asignada(uuid,text)', '20261217T0200_e5e2_asignacion_pantalla');
select public._restaurar_funcion('public.conta_asignacion_cuentas(uuid)', '20261217T0200_e5e2_asignacion_pantalla');
select public._restaurar_funcion('public.conta_asignacion_guardar(uuid,text,text,text)', '20261217T0200_e5e2_asignacion_pantalla');

drop function if exists public._conta_suplido_cuenta_nueva(uuid, text, text);
drop function if exists public.conta_asignacion_iva_borrar(uuid, numeric, text);
drop function if exists public.conta_asignacion_iva_guardar(uuid, numeric, text, text, text);
drop function if exists public.conta_asignacion_serie_guardar(uuid, smallint, text);
drop function if exists public.conta_serie_asignada(uuid);
drop function if exists public._conta_suplidos_base_de_siempre(uuid);
drop function if exists public._conta_asignacion_tipo_retencion(uuid, text);
