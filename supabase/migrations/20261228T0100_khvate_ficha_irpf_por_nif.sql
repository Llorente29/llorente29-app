-- supabase/migrations/20261228T0100_khvate_ficha_irpf_por_nif.sql
--
-- LABORAL · La tarjeta «Su IRPF» de la ficha busca la última nómina por el NIF de la persona.
-- cambia: public.lab_ficha(uuid) · prueba: supabase/staging/sql/20261228_khvate_ficha_irpf_prueba.sql
--
-- lab_ficha casaba la última nómina de Cegid por código de trabajador dentro del paquete del que vino la persona. El código se repite entre empresas y
-- cambia al volver a entrar: tras corregir la empresa de alguien podía salir la nómina de otra persona. Ahora casa como la pestaña Nóminas
-- (lab_ficha_nominas): SU NIF, solo paquetes volcados, y un mes repetido lo manda el último subido. Sin NIF no sale ninguna.
--
-- Solo cambia ese bloque de la función, sin tocar su firma. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261228T0100_khvate_ficha_irpf_por_nif.down.sql
set local lock_timeout = '10s';
select public._respaldar_funcion('public.lab_ficha(uuid)', '20261228T0100');
do $parche$
declare
  v_def   text := pg_get_functiondef('public.lab_ficha(uuid)'::regprocedure);
  v_viejo text := $viejo$  -- Su última nómina de Cegid (del lote del que vino la persona).
  if lp.lote_id is not null and lp.codigo_cegid is not null then
    select jsonb_build_object('periodo', lpad((n.datos ->> 'mes'), 2, '0') || '/' || (n.datos ->> 'anio'),
             'bruto', public._lab_num(n.datos ->> 'Devengado'), 'liquido', public._lab_num(n.datos ->> 'Líquido'),
             'coste', public._lab_num(n.datos ->> 'Coste'), 'retencion', public._lab_num(n.datos ->> 'Retención'),
             'base_irpf', public._lab_num(n.datos ->> 'Base I.R.P.F.'))
      into v_nom
      from public.lab_import_fila n
     where n.lote_id = lp.lote_id and n.hoja = 'nominas' and public._lab_txt(n.datos, 'trabajador') = lp.codigo_cegid
     order by public._lab_num(n.datos ->> 'anio') desc, public._lab_num(n.datos ->> 'mes') desc limit 1;
  end if;$viejo$;
  v_nuevo text := $nuevo$  -- Su última nómina de Cegid: la que lleva SU NIF, como en la pestaña Nóminas (el código de trabajador se repite entre empresas).
  if public._lab_nif(e.dni) is not null then
    select jsonb_build_object('periodo', lpad((n.datos ->> 'mes'), 2, '0') || '/' || (n.datos ->> 'anio'),
             'bruto', public._lab_num(n.datos ->> 'Devengado'), 'liquido', public._lab_num(n.datos ->> 'Líquido'),
             'coste', public._lab_num(n.datos ->> 'Coste'), 'retencion', public._lab_num(n.datos ->> 'Retención'),
             'base_irpf', public._lab_num(n.datos ->> 'Base I.R.P.F.'))
      into v_nom
      from public.lab_import_fila n
      join public.lab_import_lote l on l.id = n.lote_id and l.account_id = n.account_id
     where n.account_id = e.account_id and n.hoja = 'nominas' and n.estado in ('ok', 'aviso')
       and l.estado not in ('deshecho', 'descartado') and l.resumen ? 'volcado'
       and (l.id = lp.lote_id or l.company_id = e.company_id)
       and public._lab_nif(n.datos ->> 'nif') = public._lab_nif(e.dni)
       and public._lab_num(n.datos ->> 'anio') is not null and public._lab_num(n.datos ->> 'mes') between 1 and 12
     order by public._lab_num(n.datos ->> 'anio') desc, public._lab_num(n.datos ->> 'mes') desc, l.subido_at desc, l.id,
              coalesce(public._lab_num(n.datos ->> 'recibo'), 1), n.fila_n desc
     limit 1;
  end if;$nuevo$;
begin
  -- Pasada dos veces, la segunda no hace nada.
  if position(v_nuevo in v_def) > 0 then return; end if;
  if position(v_viejo in v_def) = 0 then raise exception 'lab_ficha no tiene el bloque de la última nómina que se esperaba: no se toca nada.' using errcode = 'P0001'; end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $parche$;
