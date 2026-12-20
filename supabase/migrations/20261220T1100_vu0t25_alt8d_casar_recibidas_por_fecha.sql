-- supabase/migrations/20261220T1100_vu0t25_alt8d_casar_recibidas_por_fecha.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261220_vu0t25_alt8d_casar_por_fecha_prueba.sql
--
-- ALT8d · «Traer de ERP10» casaba una recibida con otra ya en Sumied por proveedor + n.º de factura + total. El 78 tiene dos recibidas
-- del mismo proveedor con n.º «2025» y 49,95 € (4/08 y 4/09/2025): la segunda se casaba con la primera y no se creaba (faltaba en el
-- 303 3T y el 130 3T y 4T). Ahora:
--   1. una recibida que Sumied creó de OTRA clave de ERP10 (conta_estimacion_erp10.como = 'nueva' de otro ejercicio/actividad/Numero)
--      ya no vale para casar: es de esa otra;
--   2. entre las que sí valen, va primero la que tiene la misma fecha;
--   3. si la clave traída tenía una fila 'casada'/'ya_guardada' puesta a una recibida que es de otra clave, esa fila se quita y la
--      recibida se crea (la fila equivocada de la traída anterior).
--   4. si sigue habiendo otra de este proveedor con el mismo n.º y total (la del trigger «Repetida»), la nueva se crea ya marcada «No es
--      repetida» (not_duplicate_confirmed_at): ERP10 las trae como dos facturas distintas.
-- Solo cambia esa función (misma firma, con respaldo). Ninguna fila se mueve aquí: al volver a traer se crea la que falta.
-- Vuelta atrás: supabase/vuelta-atras/20261220T1100_vu0t25_alt8d_casar_recibidas_por_fecha.down.sql

do $$
declare
  v_firma constant text := 'public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)';
  v_def text; v_n int;
  v_a1 constant text := '       order by i.created_at limit 1;' || chr(10) || '      -- SYN2c ·';
  v_n1 constant text :=
    '         -- ALT8d · Si Sumied la creó de OTRA clave de ERP10, es de esa otra: no vale para casar.' || chr(10) ||
    '         and not exists (select 1 from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = ''recibida''' || chr(10) ||
    '                           and k.documento_id = i.id and k.como = ''nueva''' || chr(10) ||
    '                           and not (k.ejercicio = (r->>''ejercicio'')::int and k.actividad = (r->>''actividad'')::int and k.numero = (r->>''numero'')::int))' || chr(10) ||
    '       order by (i.invoice_date = v_fecha) desc nulls last, i.created_at limit 1;' || chr(10) ||
    '      -- SYN2c ·';
  v_a2 constant text := '         limit 1;' || chr(10) || '      end if;' || chr(10) || chr(10) || '      if v_ya is not null then';
  v_n2 constant text :=
    '         limit 1;' || chr(10) || '      end if;' || chr(10) ||
    '      -- ALT8d · La fila ''casada''/''ya_guardada'' de una traída anterior que apuntaba a la recibida de otra clave sobra (siempre, case o no con otra).' || chr(10) ||
    '        delete from public.conta_estimacion_erp10 k where k.company_id = p_company and k.tipo = ''recibida'' and k.como in (''casada'', ''ya_guardada'')' || chr(10) ||
    '           and k.ejercicio = (r->>''ejercicio'')::int and k.actividad = (r->>''actividad'')::int and k.numero = (r->>''numero'')::int' || chr(10) ||
    '           and exists (select 1 from public.conta_estimacion_erp10 o where o.company_id = p_company and o.tipo = ''recibida'' and o.documento_id = k.documento_id' || chr(10) ||
    '                         and o.como = ''nueva'' and o.id <> k.id);' || chr(10) ||
    chr(10) || '      if v_ya is not null then';
  v_a3 constant text := '        needs_review, notes, created_by_name)' || chr(10) || '      values (v_account, p_company, v_sup, case when v_total < 0';
  v_n3 constant text := '        needs_review, notes, created_by_name, not_duplicate_confirmed_at)' || chr(10) || '      values (v_account, p_company, v_sup, case when v_total < 0';
  v_a4 constant text := 'coalesce(v_ret_nota, '''')), coalesce(v_quien, ''ERP10''))' || chr(10) || '      returning id into v_inv;';
  v_n4 constant text := 'coalesce(v_ret_nota, '''')), coalesce(v_quien, ''ERP10''),' || chr(10) ||
    '        -- ALT8d · ERP10 la trae como factura distinta de otra del mismo proveedor, n.º y total (otra fecha): ya marcada «No es repetida».' || chr(10) ||
    '        case when v_sup is not null and exists (select 1 from public.supplier_invoice o where o.account_id = v_account and o.supplier_id = v_sup' || chr(10) ||
    '                  and public.conta_clave_numero(o.invoice_number) = public.conta_clave_numero(r->>''factura'')' || chr(10) ||
    '                  and round(o.grand_total * 100) = round(abs(v_total) * 100) and o.status not in (''anulada'', ''descartada'') and o.not_duplicate_confirmed_at is null' || chr(10) ||
    '                  and (o.invoice_date is distinct from v_fecha or o.company_id <> p_company))' || chr(10) ||
    '             then now() end)' || chr(10) || '      returning id into v_inv;';
  v_a5 constant text := 'and k.numero = (r->>''numero'')::int) then' || chr(10) || '        -- ALT8 · La que Sumied creó';
  v_n5 constant text :=
    'and k.numero = (r->>''numero'')::int' || chr(10) ||
    '                  -- ALT8d · no cuenta la fila equivocada de una traída anterior: casada con una recibida que es de otra clave' || chr(10) ||
    '                  and not (k.como in (''casada'', ''ya_guardada'') and exists (select 1 from public.conta_estimacion_erp10 o' || chr(10) ||
    '                             where o.company_id = p_company and o.tipo = ''recibida'' and o.documento_id = k.documento_id and o.como = ''nueva'' and o.id <> k.id))) then' || chr(10) ||
    '        -- ALT8 · La que Sumied creó';
begin
  v_def := pg_get_functiondef(to_regprocedure(v_firma));
  if strpos(v_def, 'ALT8d') > 0 then return; end if;   -- ya pasó
  v_n := (length(v_def) - length(replace(v_def, v_a1, ''))) / length(v_a1);
  if v_n <> 1 then raise exception 'ALT8d: el ancla 1 sale % veces, y era 1: no se toca.', v_n; end if;
  v_n := (length(v_def) - length(replace(v_def, v_a2, ''))) / length(v_a2);
  if v_n <> 1 then raise exception 'ALT8d: el ancla 2 sale % veces, y era 1: no se toca.', v_n; end if;
  v_n := (length(v_def) - length(replace(v_def, v_a3, ''))) / length(v_a3);
  if v_n <> 1 then raise exception 'ALT8d: el ancla 3 sale % veces, y era 1: no se toca.', v_n; end if;
  v_n := (length(v_def) - length(replace(v_def, v_a4, ''))) / length(v_a4);
  if v_n <> 1 then raise exception 'ALT8d: el ancla 4 sale % veces, y era 1: no se toca.', v_n; end if;
  v_n := (length(v_def) - length(replace(v_def, v_a5, ''))) / length(v_a5);
  if v_n <> 1 then raise exception 'ALT8d: el ancla 5 sale % veces, y era 1: no se toca.', v_n; end if;
  perform public._respaldar_funcion(v_firma, '20261220T1100_vu0t25_alt8d_casar_recibidas_por_fecha');
  execute replace(replace(replace(replace(replace(v_def, v_a1, v_n1), v_a2, v_n2), v_a3, v_n3), v_a4, v_n4), v_a5, v_n5);
end $$;

do $$ begin
  if strpos(pg_get_functiondef('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)'::regprocedure), 'ALT8d') = 0 then
    raise exception 'ALT8d: conta_estimacion_traer_erp10 no ha quedado cambiada.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'conta_estimacion_traer_erp10') <> 1 then
    raise exception 'ALT8d: hay una sobrecarga de conta_estimacion_traer_erp10.';
  end if;
end $$;
