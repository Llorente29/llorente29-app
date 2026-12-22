-- supabase/migrations/20261223T1400_xnb8jd_traer_autoliquidadas.sql
-- cambia: public._conta_traer_lo_nuevo · prueba: supabase/staging/sql/20261223_xnb8jd_traer_autoliquidadas_prueba.sql
-- cambia: public._conta_traer_seguir · prueba: supabase/staging/sql/20261223_xnb8jd_traer_autoliquidadas_prueba.sql
-- cambia: public.conta_libro_apuntes_347 · prueba: supabase/staging/sql/20261223_xnb8jd_traer_autoliquidadas_prueba.sql
--
-- UNA COMPRA AUTOLIQUIDADA TRAÍDA DE ERP10 ENTRA AUTOLIQUIDADA (22/12).
--
-- Lo que pasaba: al traer de ERP10 (la carga entera, «lo nuevo» y la traída sola), a la 472 de una recibida se le ponía siempre un tipo de IVA
-- corriente. Si la factura es autoliquidada (el proveedor no cobra el IVA y su asiento lleva también la 477 por lo mismo), el libro la tomaba por
-- una compra normal: el 303 la deducía en la [28]/[29] sin devengarla. Medido en QBO: 91 apuntes, 6 de ellos del 4T de 2026 (169,71 €).
--
--   1 · _conta_traer_tipo_iva (nueva): el tipo de un apunte de IVA traído. Si es de una recibida y la 477 de su asiento suma lo mismo que la 472,
--       es autoliquidada: «Compra en otro país de la UE» si la ficha del proveedor es de otro país de la UE con su NIF-IVA (la regla 11, con
--       conta_proveedor_iva_clase), y si no, «Inversión del sujeto pasivo». Con una 477 que no suma lo mismo, o con otro tipo que el 21 %, no se
--       inventa: el apunte entra sin tipo, se cuenta y el cuadre de cada noche lo enseña. Las demás, como siempre.
--   2 · _conta_traer_lo_nuevo y _conta_traer_seguir la usan. Nada más cambia en ellas.
--   3 · conta_libro_apuntes_347: una autoliquidada cuenta en el 347 por su base también si nació en Sumied (el libro guarda base + cuota en su
--       total: una de 40 € contaba 48,40 €). Las traídas ya iban así desde la 20261223T1000.
--
-- No toca filas. Vuelta atrás: supabase/vuelta-atras/20261223T1400_xnb8jd_traer_autoliquidadas.down.sql

create or replace function public._conta_traer_tipo_iva(p_asiento jsonb, p_iva jsonb, p_terceros jsonb)
returns uuid language plpgsql stable security definer set search_path = public as $$
declare v_472 numeric; v_477 numeric; v_sup uuid; v_clase text; v_id uuid;
begin
  if p_iva->>'libro' = 'received' then
    select coalesce(sum((x->>'debe')::numeric - (x->>'haber')::numeric) filter (where x->>'cuenta' like '472%'), 0),
           coalesce(sum((x->>'haber')::numeric - (x->>'debe')::numeric) filter (where x->>'cuenta' like '477%'), 0)
      into v_472, v_477
      from jsonb_array_elements(coalesce(p_asiento->'apuntes', '[]')) x;
    if v_477 <> 0 then
      if v_477 <> v_472 then return null; end if;
      -- Su proveedor, el de la cuenta 40x o 41x del asiento.
      select (p_terceros->(x->>'cuenta')->>'supplier')::uuid into v_sup
        from jsonb_array_elements(p_asiento->'apuntes') x
       where x->>'cuenta' ~ '^4[01]' and p_terceros->(x->>'cuenta')->>'supplier' is not null limit 1;
      select public.conta_proveedor_iva_clase(s.country_code, s.tax_id_type, s.tax_id, s.tax_id_check_status, s.vat_regime) into v_clase
        from public.supplier s where s.id = v_sup;
      select r.id into v_id from public.tax_rate r
       where r.is_system and r.valid_to is null and r.rate = (p_iva->>'tipo')::numeric
         and r.code = case when v_clase = 'intracomunitaria' then 'ue_compra' else 'isp' end;
      return v_id;
    end if;
  end if;
  select r.id into v_id from public.tax_rate r
   where r.rate = (p_iva->>'tipo')::numeric and r.treatment = 'taxed' and r.valid_to is null and r.name like 'IVA%' limit 1;
  return v_id;
end $$;
comment on function public._conta_traer_tipo_iva(jsonb, jsonb, jsonb) is
  'xnb8jd (1400). El tipo de IVA de un apunte traído de ERP10: el de una recibida autoliquidada (la 477 de su asiento suma lo mismo que la 472), «ue_compra» o «isp» según la ficha del proveedor; el de las demás, el corriente. Nulo: no se sabe.';
revoke all on function public._conta_traer_tipo_iva(jsonb, jsonb, jsonb) from public, anon, authenticated;

select public._respaldar_funcion('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', '20261223T1400_xnb8jd_traer_autoliquidadas');
select public._respaldar_funcion('public._conta_traer_seguir(uuid,timestamp with time zone)', '20261223T1400_xnb8jd_traer_autoliquidadas');
select public._respaldar_funcion('public.conta_libro_apuntes_347(uuid,integer)', '20261223T1400_xnb8jd_traer_autoliquidadas');

do $do$
declare v_def text; v_viejo text; v_nuevo text; v_n int; v_que text;
begin
  foreach v_que in array array['public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', 'public._conta_traer_seguir(uuid,timestamp with time zone)',
                               'public.conta_libro_apuntes_347(uuid,integer)'] loop
    v_def := pg_get_functiondef(v_que::regprocedure);
    continue when strpos(v_def, 'xnb8jd') > 0;   -- ya pasada
    if v_que like '%apuntes_347%' then
      v_viejo := $v$                           else coalesce((v.fila).total, case when (v.fila).reverse_charge or (v.fila).operation_key = '09' then v.tax_base
                                                              else coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end) end,$v$;
      v_nuevo := $n$                           -- xnb8jd · Una autoliquidada, solo su base, también la nacida en Sumied: el total del libro lleva además la cuota.
                           when v.book <> 'issued' and ((v.fila).reverse_charge or (v.fila).operation_key = '09') then v.tax_base
                           else coalesce((v.fila).total, coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0)) end,$n$;
    else
      -- El sangrado es el de cada una.
      v_nuevo := case when v_que like '%seguir%' then '  ' else '' end;
      v_viejo := v_nuevo || $v$        select r.id into v_tipo_id from public.tax_rate r
$v$ || v_nuevo || $v$         where r.rate = (l->'iva'->>'tipo')::numeric and r.treatment = 'taxed' and r.valid_to is null and r.name like 'IVA%' limit 1;$v$;
      v_nuevo := v_nuevo || $n$        v_tipo_id := public._conta_traer_tipo_iva(a, l->'iva', v_tercero);   -- xnb8jd · la autoliquidada, como tal$n$;
    end if;
    v_n := (length(v_def) - length(replace(v_def, v_viejo, ''))) / length(v_viejo);
    if v_n <> 1 then
      raise exception 'xnb8jd: % no es la medida (el trozo que cambia está % veces, no una): no se toca.', v_que, v_n;
    end if;
    execute replace(v_def, v_viejo, v_nuevo);
  end loop;
end $do$;
