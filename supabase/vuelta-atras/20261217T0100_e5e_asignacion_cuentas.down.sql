-- supabase/vuelta-atras/20261217T0100_e5e_asignacion_cuentas.down.sql
--
-- Vuelta atrás de la 0100 (E5e): las tres funciones vuelven a buscar sus cuentas como antes (el mismo trozo, al revés) y
-- fuera la tabla y las funciones nuevas. Lo que se haya cambiado en la pestaña se pierde: Sumied vuelve a la 4700/4750,
-- la 4751 de cada modelo y la primera 473 de siempre. No toca ningún asiento ni ninguna factura.

do $do$
declare
  v_def text := pg_get_functiondef('public.conta_impuesto_303_contabilizar(uuid)'::regprocedure);
  v_viejo text := $viejo$  select min(code) into v_4700 from public.company_account where company_id = r.company_id and template_code = '4700';
  select min(code) into v_4750 from public.company_account where company_id = r.company_id and template_code = '4750';
$viejo$;
  v_nuevo text := $nuevo$  -- E5e: las de Parámetros › Asignación de cuentas (sembradas con la 4700 y la 4750 de siempre).
  v_4700 := public.conta_cuenta_asignada(r.company_id, '303_deudor');
  v_4750 := public.conta_cuenta_asignada(r.company_id, '303_acreedor');
$nuevo$;
begin
  if strpos(v_def, 'conta_cuenta_asignada') = 0 then return; end if;   -- ya devuelta
  if (length(v_def) - length(replace(v_def, v_nuevo, ''))) / length(v_nuevo) <> 1 then
    raise exception 'E5e vuelta atrás: conta_impuesto_303_contabilizar no es la de la E5e: no se toca.';
  end if;
  execute replace(v_def, v_nuevo, v_viejo);
end $do$;

do $do$
declare
  v_def text := pg_get_functiondef('public.conta_impuesto_casar_cargo(uuid,uuid)'::regprocedure);
  v_viejo1 text := $viejo$    select min(code) into v_cta from public.company_account where company_id = r.company_id and template_code like '4751%' and withholding_model = r.form_code
     having count(*) = 1;
    if v_cta is null then
      select min(code) into v_cta from public.company_account where company_id = r.company_id and template_code like '4751%' and kind <> 'template'
       having count(*) = 1;
    end if;
$viejo$;
  v_nuevo1 text := $nuevo$    -- E5e: la subcuenta de cierre de Parámetros › Asignación de cuentas (la 4751 de su modelo, como antes).
    v_cta := public.conta_cuenta_asignada(r.company_id, r.form_code || '_cierre');
$nuevo$;
  v_viejo2 text := $viejo$    select min(code) into v_cta from public.company_account where company_id = r.company_id
       and template_code = case when r.result_kind = 'to_pay' then '4750' else '4700' end;
$viejo$;
  v_nuevo2 text := $nuevo$    -- E5e: el resultado acreedor/deudor del 303 de Parámetros › Asignación de cuentas.
    v_cta := public.conta_cuenta_asignada(r.company_id, case when r.result_kind = 'to_pay' then '303_acreedor' else '303_deudor' end);
$nuevo$;
begin
  if strpos(v_def, 'conta_cuenta_asignada') = 0 then return; end if;   -- ya devuelta
  if (length(v_def) - length(replace(v_def, v_nuevo1, ''))) / length(v_nuevo1) <> 1
     or (length(v_def) - length(replace(v_def, v_nuevo2, ''))) / length(v_nuevo2) <> 1 then
    raise exception 'E5e vuelta atrás: conta_impuesto_casar_cargo no es la de la E5e: no se toca.';
  end if;
  execute replace(replace(v_def, v_nuevo1, v_viejo1), v_nuevo2, v_viejo2);
end $do$;

do $do$
declare
  v_def text := pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure);
  v_viejo text := $viejo$    select code into v_cta473 from public.company_account where company_id = v_f.company_id and coalesce(template_code, code) like '473%' order by code limit 1;
$viejo$;
  v_nuevo text := $nuevo$    -- E5e: la retención de expedidas de Parámetros › Asignación de cuentas (la primera 473, como antes).
    v_cta473 := public.conta_cuenta_asignada(v_f.company_id, 'ret_exp_profesionales');
$nuevo$;
begin
  if strpos(v_def, 'conta_cuenta_asignada') = 0 then return; end if;   -- ya devuelta
  if (length(v_def) - length(replace(v_def, v_nuevo, ''))) / length(v_nuevo) <> 1 then
    raise exception 'E5e vuelta atrás: conta_venta_emitir no es la de la E5e: no se toca.';
  end if;
  execute replace(v_def, v_nuevo, v_viejo);
end $do$;

drop function if exists public.conta_asignacion_guardar(uuid, text, text, text);
drop function if exists public.conta_asignacion_cuentas(uuid);
drop function if exists public.conta_cuenta_asignada(uuid, text);
drop table if exists public.conta_asignacion_cuenta;
drop function if exists public._conta_asignacion_casillas();
