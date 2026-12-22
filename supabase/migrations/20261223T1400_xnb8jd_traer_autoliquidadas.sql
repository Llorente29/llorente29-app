-- supabase/migrations/20261223T1400_xnb8jd_traer_autoliquidadas.sql
-- cambia: public._conta_traer_lo_nuevo · prueba: supabase/staging/sql/20261223_xnb8jd_traer_autoliquidadas_prueba.sql
-- cambia: public._conta_traer_seguir · prueba: supabase/staging/sql/20261223_xnb8jd_traer_autoliquidadas_prueba.sql
-- cambia: public.conta_libro_apuntes_347 · prueba: supabase/staging/sql/20261223_xnb8jd_traer_autoliquidadas_prueba.sql
-- cambia: public._conta_349_lineas · prueba: supabase/staging/sql/20261223_xnb8jd_traer_autoliquidadas_prueba.sql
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
--       inventa: el apunte entra sin tipo y se dice. Las demás, como siempre.
--   2 · _conta_traer_lo_nuevo y _conta_traer_seguir la usan. Una que se queda sin tipo sale en «lo que hay que mirar»; y sola (sin nadie delante) no
--       entra: se aparta con su porqué. Nada más cambia en ellas.
--   3 · conta_libro_apuntes_347: una autoliquidada cuenta en el 347 por su base también si nació en Sumied (el libro guarda base + cuota en su
--       total: una de 40 € contaba 48,40 €). Las traídas ya iban así desde la 20261223T1000.
--   4 · _conta_349_lineas: una traída de ERP10 de otro país de la UE toma el NIF, el país, el nombre y la clave de la factura de su asiento, si solo
--       hay una (lo traído no lleva la contraparte en el libro). Sin esto saldría en el 349 sin NIF, y corregir la ficha no serviría.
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
      -- Su proveedor, el de la cuenta del asiento que lo tiene (la 40x o 41x; en una de inmovilizado, la 523 o la 173).
      select (p_terceros->(x->>'cuenta')->>'supplier')::uuid into v_sup
        from jsonb_array_elements(p_asiento->'apuntes') x
       where p_terceros->(x->>'cuenta')->>'supplier' is not null order by (x->>'cuenta' ~ '^4[01]') desc limit 1;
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
select public._respaldar_funcion('public._conta_349_lineas(uuid,integer,text)', '20261223T1400_xnb8jd_traer_autoliquidadas');

do $do$
declare v_def text; v_viejo text[]; v_nuevo text[]; v_n int; v_que text; v_s text;
begin
  foreach v_que in array array['public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', 'public._conta_traer_seguir(uuid,timestamp with time zone)',
                               'public.conta_libro_apuntes_347(uuid,integer)', 'public._conta_349_lineas(uuid,integer,text)'] loop
    v_def := pg_get_functiondef(v_que::regprocedure);
    continue when strpos(v_def, 'xnb8jd') > 0;   -- ya pasada
    if v_que like '%apuntes_347%' then
      v_viejo := array[$v$                           else coalesce((v.fila).total, case when (v.fila).reverse_charge or (v.fila).operation_key = '09' then v.tax_base
                                                              else coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end) end,$v$,
        -- La rama de estimación.
        $v$           'total', coalesce(v.total, case when v.reverse_charge or v.operation_key = '09' then v.tax_base
                                           else coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end),$v$];
      v_nuevo := array[$n$                           -- xnb8jd · Una autoliquidada, solo su base, también la nacida en Sumied: el total del libro lleva además la cuota.
                           when v.book <> 'issued' and ((v.fila).reverse_charge or (v.fila).operation_key = '09') then v.tax_base
                           else coalesce((v.fila).total, coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0)) end,$n$,
        $n$           'total', case when v.book <> 'issued' and (v.reverse_charge or v.operation_key = '09') then v.tax_base   -- xnb8jd · como arriba
                         else coalesce(v.total, coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0)) end,$n$];
    elsif v_que like '%349%' then
      v_viejo := array[$v$    left join public.supplier_invoice si on a.source_type = 'supplier_invoice' and si.id = a.source_id and si.account_id = v_acc$v$];
      v_nuevo := array[$n$    -- xnb8jd · Lo traído de ERP10 no lleva su factura en el libro: es la de su asiento, si solo hay una.
    left join public.supplier_invoice si on si.account_id = v_acc and si.id = case a.source_type when 'supplier_invoice' then a.source_id when 'migrated' then (
      select case when count(*) = 1 then min(x.id::text)::uuid end from public.supplier_invoice x
       where x.journal_entry_id = a.entry_id and x.account_id = v_acc and x.discarded_at is null and x.status not in ('anulada', 'descartada')) end$n$];
    else
      -- El sangrado es el de cada una.
      v_s := case when v_que like '%seguir%' then '  ' else '' end;
      v_viejo := array[v_s || $v$        select r.id into v_tipo_id from public.tax_rate r
$v$ || v_s || $v$         where r.rate = (l->'iva'->>'tipo')::numeric and r.treatment = 'taxed' and r.valid_to is null and r.name like 'IVA%' limit 1;$v$,
        $v$case when l->'iva'->>'libro' = 'received' then 'yes' end, 'facturas', 1));
$v$ || v_s || $v$        else
$v$];
      v_nuevo := array[v_s || $n$        v_tipo_id := public._conta_traer_tipo_iva(a, l->'iva', v_tercero);   -- xnb8jd · la autoliquidada, como tal$n$,
        v_viejo[2] || $n$          -- xnb8jd · Una compra con IVA repercutido que no se sabe declarar: se dice, y sola no entra.
          if l->'iva'->>'libro' = 'received' and exists (select 1 from jsonb_array_elements(a->'apuntes') z where z->>'cuenta' like '477%') then
$n$ || case when v_s = '' then $n$            if p_sola then
              raise exception 'Lleva IVA repercutido y no se sabe qué parte es autoliquidada: mírala y tráela con «Traer lo nuevo».' using errcode = '23514', hint = 'autoliquidada_dudosa';
            end if;
$n$ else '' end || $n$            v_mirar := v_mirar || jsonb_build_object('que', 'factura', 'frase',
              format('El asiento %s del %s lleva IVA repercutido y no se sabe qué parte es autoliquidada: ha entrado, pero su IVA no está en el libro. Ponle su tipo.',
                     coalesce(nullif(a->>'documento', ''), a->>'clave'), to_char((a->>'fecha')::date, 'DD/MM/YYYY')));
          end if;
$n$];
    end if;
    for i in 1 .. array_length(v_viejo, 1) loop
      v_n := (length(v_def) - length(replace(v_def, v_viejo[i], ''))) / length(v_viejo[i]);
      if v_n <> 1 then
        raise exception 'xnb8jd: % no es la medida (el trozo % que cambia está % veces, no una): no se toca.', v_que, i, v_n;
      end if;
      v_def := replace(v_def, v_viejo[i], v_nuevo[i]);
    end loop;
    execute v_def;
  end loop;
end $do$;
