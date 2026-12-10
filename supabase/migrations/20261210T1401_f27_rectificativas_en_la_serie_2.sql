-- supabase/migrations/20261210T1401_f27_rectificativas_en_la_serie_2.sql
--
-- F27 · Las rectificativas de QBO, en la serie 2 de ERP10 (Julio, 10/12). Dos funciones, cada una con UN trozo exacto cambiado
-- sobre el cuerpo vigente (como la E5e): si el trozo no está una sola vez, para y no toca nada.
--
-- cambia: public.conta_venta_corregir · prueba: supabase/staging/sql/20261210_f27_rectificativas_serie_2_prueba.sql
--   La rectificativa que se prepara va en la serie de rectificativas de QBO (_conta_qbo_serie_rectificativas, la 1400) si la
--   empresa la tiene; si no, en la «R» de siempre. La de un cierre del día, siempre en la «R».
-- cambia: public.conta_venta_emitir · prueba: supabase/staging/sql/20261210_f27_rectificativas_serie_2_prueba.sql
--   Una rectificativa en esa serie se numera con _conta_qbo_numerar_leido (ERP10 leído hace menos de 30 minutos; el mayor de
--   ERP10 y de Sumied, más uno). Todo lo demás, igual: las demás facturas siguen con su contador.
-- Las mismas firmas. Respaldo antes (_respaldar_funcion), para la vuelta atrás. Ninguna cambia filas al aplicarse. Nada en el
-- camino del pedido. Vuelta atrás: supabase/vuelta-atras/20261210T1401_f27_rectificativas_en_la_serie_2.down.sql

select public._respaldar_funcion('public.conta_venta_corregir(uuid,text,text,text)', '20261210T1401_f27_rectificativas_en_la_serie_2');
select public._respaldar_funcion('public.conta_venta_emitir(uuid,text)', '20261210T1401_f27_rectificativas_en_la_serie_2');

do $do$
declare
  v_def text := pg_get_functiondef('public.conta_venta_corregir(uuid,text,text,text)'::regprocedure);
  v_viejo text := $viejo$  values (v_f.account_id, v_f.company_id, 'rectificativa', v_f.origin, 'R', (now() at time zone 'Europe/Madrid')::date,$viejo$;
  v_nuevo text := $nuevo$  values (v_f.account_id, v_f.company_id, 'rectificativa', v_f.origin,
          -- F27 · La de QBO, en su serie 2 (la de ERP10); las demás y la de un cierre del día, en la «R».
          case when v_f.origin = 'cierre_dia' then 'R' else coalesce(public._conta_qbo_serie_rectificativas(v_f.company_id), 'R') end,
          (now() at time zone 'Europe/Madrid')::date,$nuevo$;
begin
  if strpos(v_def, '_conta_qbo_serie_rectificativas') > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'F27: conta_venta_corregir no es la medida (la serie «R» no está una sola vez): no se toca.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $do$;

do $do$
declare
  v_def text := pg_get_functiondef('public.conta_venta_emitir(uuid,text)'::regprocedure);
  v_viejo text := $viejo$  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_f.company_id, v_f.account_id, v_serie, case when v_por_anio then v_anio else 0 end, v_empieza)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = public.customer_invoice_counter.last_number + 1
  returning last_number into v_num;
$viejo$;
  v_nuevo text := $nuevo$  -- F27 · Una rectificativa de QBO, en su serie 2: con ERP10 leído hace menos de 30 minutos, el mayor de ERP10 y de Sumied, más uno.
  if v_f.doc_type = 'rectificativa' and v_serie = public._conta_qbo_serie_rectificativas(v_f.company_id) then
    v_num := public._conta_qbo_numerar_leido(v_f.company_id, v_serie, v_anio);
  else
  insert into public.customer_invoice_counter (company_id, account_id, series_code, fiscal_year, last_number)
  values (v_f.company_id, v_f.account_id, v_serie, case when v_por_anio then v_anio else 0 end, v_empieza)
  on conflict (company_id, series_code, fiscal_year) do update set last_number = public.customer_invoice_counter.last_number + 1
  returning last_number into v_num;
  end if;
$nuevo$;
begin
  if strpos(v_def, '_conta_qbo_numerar_leido') > 0 then return; end if;   -- ya pasada
  if (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo) <> 1 then
    raise exception 'F27: conta_venta_emitir no es la medida (el contador no está una sola vez): no se toca.';
  end if;
  execute replace(v_def, v_viejo, v_nuevo);
end $do$;
