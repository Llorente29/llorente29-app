-- supabase/migrations/20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores.sql
-- cambia: public.company_chart_activate(uuid,boolean,text), public.conta_alta_sociedad_empresa(uuid,uuid,jsonb) · prueba: supabase/staging/sql/20261226_d5szpu_soc4_alta_sin_proveedores_prueba.sql
--
-- SOC4 · CREAR UNA SOCIEDAD YA NO ENLAZA LOS PROVEEDORES DE TODO EL DESPACHO PARA BORRARLOS DESPUÉS.
-- El alta activaba el plan con «cuenta común de proveedores»: un enlace por cada proveedor del despacho (4.620 el 26/12), y la línea siguiente los quitaba todos, porque
-- no son suyos (esa línea se queda: no encuentra ninguno). Por cada uno, el disparador recorre la tabla de proveedores: con cada alta tardaba más, hasta pasar de los 8 s que da la conexión («base_tarda» en la
-- 1006, la 740, la 1476 y la 1392). Ahora `p_comun_proveedores` a nulo quiere decir «sin proveedores», y el alta lo pide así. Con true o false (la pantalla y las
-- empresas de prueba), exactamente como hasta ahora. La empresa queda igual que antes; solo cambia la cifra de enlaces de su primer apunte del registro del plan.
-- No toca filas. Vuelta atrás: supabase/vuelta-atras/20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores.down.sql

do $$
declare
  m constant text := '20261226T1420_d5szpu_soc4_alta_sin_enlazar_proveedores';
  c record; v_def text;
begin
  for c in select * from (values
    ('public.company_chart_activate(uuid,boolean,text)',
     E'     where s.account_id = v_cuenta and s.archived_at is null\n     order by 3, s.name, s.id\n',
     E'     where s.account_id = v_cuenta and s.archived_at is null\n       and p_comun_proveedores is not null   -- SOC4 · nulo: sin proveedores (el alta de una sociedad: los del despacho no son suyos)\n     order by 3, s.name, s.id\n'),
    ('public.conta_alta_sociedad_empresa(uuid,uuid,jsonb)',
     '  perform public.company_chart_activate(v_company, true, v.ok_por_nombre);',
     '  perform public.company_chart_activate(v_company, null, v.ok_por_nombre);')
  ) t(f, viejo, nuevo) loop
    v_def := pg_get_functiondef(c.f::regprocedure);
    if strpos(v_def, c.nuevo) > 0 then continue; end if;   -- ya pasó
    if (length(v_def) - length(replace(v_def, c.viejo, ''))) / length(c.viejo) <> 1 then raise exception 'SOC4: % no es la medida: no se toca.', c.f; end if;
    perform public._respaldar_funcion(c.f, m);
    execute replace(v_def, c.viejo, c.nuevo);
  end loop;
end $$;
