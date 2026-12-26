-- supabase/migrations/20261226T1700_ek8c0r_recibidas_de_una_vez.sql
--
-- TIEMPOS · «Revisar» y «Facturas recibidas» preguntaban factura a factura con qué fecha se apunta, qué cuenta se ha aprendido de su proveedor y cuál se
-- le propone. Medido el 26/12 en local, con un despacho inventado de 256 clientes y 3.220 facturas por revisar: 9.660 de las 18.490 lecturas de Revisar.
-- Aquí, lo mismo para todas las de una empresa de una sola vez.
--
-- Solo AÑADE una función de lectura: no crea tablas, no escribe y no cambia ninguna función. No decide nada: llama a las tres de siempre
-- (conta_recibida_fecha, conta_gasto_aprendido y conta_gasto_propuesto), con los permisos de quien la llama y con las guardas de cada una (regla 31).
-- La que falla no viene: la pantalla la pregunta sola, como hasta hoy, y dice su error.
-- La propuesta solo se pregunta si de su proveedor no se ha aprendido cuenta, como hace la pantalla.

create or replace function public.conta_recibidas_de_una_vez(p_company uuid, p_fechas date[], p_facturas jsonb)
returns jsonb language plpgsql stable security invoker set search_path to 'public' as $$
declare v_fechas jsonb := '{}'; v_aprendido jsonb := '{}'; v_propuesto jsonb := '{}'; v_fecha date; v_prov uuid; x record;
begin
  if coalesce(cardinality(p_fechas), 0) > 200 or jsonb_array_length(coalesce(p_facturas, '[]')) > 200 then
    raise exception 'Demasiadas facturas de una vez: 200 como mucho.' using errcode = '22023';
  end if;
  for v_fecha in select distinct f from unnest(p_fechas) f where f is not null loop
    begin
      v_fechas := v_fechas || jsonb_build_object(v_fecha::text, public.conta_recibida_fecha(p_company, v_fecha));
    exception when query_canceled then raise; when others then null;
    end;
  end loop;
  for v_prov in select distinct (f->>'proveedor')::uuid from jsonb_array_elements(coalesce(p_facturas, '[]')) f where f->>'proveedor' is not null loop
    begin
      v_aprendido := v_aprendido || jsonb_build_object(v_prov::text, public.conta_gasto_aprendido(p_company, v_prov));
    exception when query_canceled then raise; when others then null;
    end;
  end loop;
  for x in select (f->>'id')::uuid as id, (f->>'proveedor')::uuid as prov from jsonb_array_elements(coalesce(p_facturas, '[]')) f
            where f->>'id' is not null and f->>'proveedor' is not null loop
    continue when v_aprendido->(x.prov::text)->>'cuenta' is not null;
    begin
      v_propuesto := v_propuesto || jsonb_build_object(x.id::text, public.conta_gasto_propuesto(p_company, x.prov, x.id));
    exception when query_canceled then raise; when others then null;
    end;
  end loop;
  return jsonb_build_object('fechas', v_fechas, 'aprendido', v_aprendido, 'propuesto', v_propuesto);
end $$;
comment on function public.conta_recibidas_de_una_vez(uuid, date[], jsonb) is
  'TIEMPOS (26/12): conta_recibida_fecha de cada fecha, conta_gasto_aprendido de cada proveedor y, sin cuenta aprendida, conta_gasto_propuesto de cada factura ([{id, proveedor}]), de una vez. {fechas, aprendido, propuesto}. La que falla no viene. Solo lee. La usan Revisar y Facturas recibidas.';
revoke all on function public.conta_recibidas_de_una_vez(uuid, date[], jsonb) from public, anon;
grant execute on function public.conta_recibidas_de_una_vez(uuid, date[], jsonb) to authenticated;
