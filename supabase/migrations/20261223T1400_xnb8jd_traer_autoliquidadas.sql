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
  foreach v_que in array array['public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', 'public._conta_traer_seguir(uuid,timestamp with time zone)', 'public._conta_349_lineas(uuid,integer,text)'] loop
    v_def := pg_get_functiondef(v_que::regprocedure);
    continue when strpos(v_def, 'xnb8jd') > 0;   -- ya pasada
    if v_que like '%349%' then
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

-- La de la 20261223T1130, entera, con los dos trozos de xnb8jd.
create or replace function public.conta_libro_apuntes_347(p_company uuid, p_year integer)
returns setof public.vat_book_entry
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;

  -- UNA SOCIEDAD ---------------------------------------------------------------------------------------------------------------------------
  if not public._conta_303_estimacion(p_company) then
    return query
    with v as materialized (
      select x as fila, x.id, x.book, x.entry_id, x.source_type, x.tax_base, x.tax_amount, x.surcharge_amount,
             x.source_type = 'migrated' and x.entry_id is not null and nullif(btrim(coalesce(x.counterpart_tax_id, '')), '') is null as sin_nif
        from public.conta_libro_apuntes_anio(p_company, p_year) x
    ), m as materialized (            -- los asientos traídos de ERP10 cuyo apunte está en el libro sin N.I.F.
      select distinct v.entry_id, v.book <> 'issued' as recibida from v where v.sin_nif
    ), f as materialized (            -- su factura. Con dos vivas en un asiento no se sabe de quién es: se queda en «sin_nif», a la vista.
      select z.*, count(*) over (partition by z.entry_id, z.recibida) = 1 as unica from (
          select m.entry_id, m.recibida, 'customer_invoice'::text as tipo, ci.id, ci.party_id, ci.customer->>'nombre' as nombre, ci.customer->>'nif' as nif,
                 cf.country_code as pais, ci.base, coalesce(ci.tax, 0) + coalesce(ci.surcharge_amount, 0) as cuota, ci.withholding_amount as ret
            from m join public.customer_invoice ci on ci.entry_id = m.entry_id and ci.account_id = v_acc and ci.status = 'emitida'
            left join public.customer_fiscal cf on cf.party_id = ci.party_id and cf.account_id = ci.account_id
           where not m.recibida
          union all
          select m.entry_id, m.recibida, 'supplier_invoice', si.id, null::uuid, coalesce(si.issuer_name, s.legal_name, s.name),
                 coalesce(nullif(btrim(si.issuer_tax_id), ''), s.tax_id), s.country_code,
                 g.signo * si.tax_base_total, g.signo * (coalesce(si.tax_total, 0) + coalesce(si.surcharge_total, 0)), si.withholding_amount
            from m join public.supplier_invoice si on si.journal_entry_id = m.entry_id and si.account_id = v_acc and si.discarded_at is null
                                                  and si.status not in ('anulada', 'descartada')
            left join public.supplier s on s.id = si.supplier_id and s.account_id = si.account_id
            cross join lateral (select case when si.doc_kind = 'credit_note' and si.grand_total > 0 then -1 else 1 end as signo) g
           where m.recibida) z
    ), a as materialized (            -- lo que dice el asiento: la autoliquidada (recibida con 477) y la retención
      select m.entry_id, m.recibida, m.recibida and coalesce(bool_or(c.code like '477%'), false) as autoliquidada,
             sum(abs(jl.credit - jl.debit)) filter (where c.code like case when m.recibida then '4751%' else '473%' end) as ret
        from m join public.journal_line jl on jl.entry_id = m.entry_id join public.company_account c on c.id = jl.company_account_id
       group by m.entry_id, m.recibida
    ), l as materialized (            -- lo que hay en el libro de ese asiento, y su primer apunte
      select m.entry_id, m.recibida, min(o.id::text)::uuid as primero, sum(o.tax_base) as base, sum(coalesce(o.tax_amount, 0) + coalesce(o.surcharge_amount, 0)) as cuota
        from m join public.vat_book_entry o on o.entry_id = m.entry_id and o.voided_at is null
                                           and (case when m.recibida then o.book in ('received', 'investment') else o.book = 'issued' end)
       group by m.entry_id, m.recibida
    ), t as materialized (
      select f.entry_id, f.recibida, f.unica, f.tipo, f.id, f.party_id, f.nombre, n.nif, n.pais, a.autoliquidada, coalesce(nullif(f.ret, 0), a.ret) as retencion, l.primero,
             -- Lo que la factura lleva sin I.V.A. y no está en el libro (una mixta): se suma una sola vez, en su primer apunte.
             coalesce(f.base - l.base, 0) + case when a.autoliquidada then 0 else f.cuota - l.cuota end as resto
        from f join a using (entry_id, recibida) join l using (entry_id, recibida)
        cross join lateral public._conta_347_nif(f.nif, f.pais) n
    )
    select w.*
      from v left join t on t.unica and v.sin_nif and t.entry_id = v.entry_id and t.recibida = (v.book <> 'issued')
      cross join lateral public._conta_347_nif((v.fila).counterpart_tax_id, null) n
      -- En el «from», una vez por apunte: «(…).*» en el select la haría una vez por columna.
      cross join lateral jsonb_populate_record(v.fila, jsonb_build_object(
             'counterpart_country', coalesce(t.pais, (v.fila).counterpart_country),
             -- El mismo N.I.F. con y sin guiones es un solo tercero.
             'counterpart_tax_id', coalesce(t.nif, n.nif), 'counterpart_name', coalesce(t.nombre, (v.fila).counterpart_name),
             'party_id', coalesce((v.fila).party_id, t.party_id),
             -- La factura en vez del apunte: así valen sus marcas («fuera del 347») y su contrato de local.
             'source_type', coalesce(t.tipo, v.source_type), 'source_id', coalesce(t.id, (v.fila).source_id),
             'reverse_charge', (v.fila).reverse_charge or coalesce(t.autoliquidada, false),
             'total', case when t.id is not null
                           then coalesce(v.tax_base, 0) + case when t.autoliquidada then 0 else coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end
                                + case when t.primero = v.id then t.resto else 0 end
                           -- xnb8jd · Una autoliquidada, solo su base, también la nacida en Sumied: el total del libro lleva además la cuota.
                           when v.book <> 'issued' and ((v.fila).reverse_charge or (v.fila).operation_key = '09') then v.tax_base
                           else coalesce((v.fila).total, coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0)) end,
             'withholding_amount', coalesce(nullif((v.fila).withholding_amount, 0),
                                            case when v.source_type = 'supplier_invoice'
                                                 then (select si.withholding_amount from public.supplier_invoice si where si.id = (v.fila).source_id and si.account_id = v_acc) end,
                                            t.retencion, 0))) w;

    -- Las recibidas contabilizadas que no están en el libro de I.V.A. (exentas o sin I.V.A.: el 303 no las lleva, el 347 sí).
    return query
    select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
             'account_id', si.account_id, 'company_id', si.company_id, 'entry_id', j.id, 'book', 'received', 'invoice_type', 'F1',
             'number', si.invoice_number, 'issue_date', si.invoice_date, 'received_date', j.entry_date,
             'counterpart_tax_id', n.nif, 'counterpart_name', coalesce(si.issuer_name, s.legal_name, s.name), 'counterpart_country', n.pais,
             'operation_key', '01', 'tax_base', i.base, 'tax_amount', i.cuota, 'total', i.base + i.cuota,
             'withholding_amount', coalesce(nullif(si.withholding_amount, 0), a.ret, 0),
             'deductible_later', false, 'reverse_charge', a.autoliquidada, 'investment_good', false,
             'source_type', 'supplier_invoice', 'source_id', si.id))).*
      from public.supplier_invoice si
      join public.journal_entry j on j.id = si.journal_entry_id and j.status = 'validado' and j.voided_at is null
      left join public.supplier s on s.id = si.supplier_id and s.account_id = si.account_id
      cross join lateral public._conta_347_nif(coalesce(nullif(btrim(si.issuer_tax_id), ''), s.tax_id), s.country_code) n
      cross join lateral (select case when si.doc_kind = 'credit_note' and si.grand_total > 0 then -1 else 1 end as signo,
                                 coalesce(si.tax_total, 0) + coalesce(si.surcharge_total, 0) as cuota) g
      cross join lateral (select coalesce(bool_or(c.code like '477%'), false) as autoliquidada, sum(abs(jl.credit - jl.debit)) filter (where c.code like '4751%') as ret
                            from public.journal_line jl join public.company_account c on c.id = jl.company_account_id where jl.entry_id = j.id) a
      cross join lateral (select g.signo * coalesce(si.tax_base_total, si.grand_total - g.cuota, 0) as base, case when a.autoliquidada then 0 else g.signo * g.cuota end as cuota) i
     where si.account_id = v_acc and si.company_id = p_company and si.discarded_at is null and si.status not in ('anulada', 'descartada')
       and extract(year from j.entry_date) = p_year
       and not exists (select 1 from public.vat_book_entry v where v.entry_id = j.id and v.voided_at is null and v.book in ('issued', 'received', 'investment'))
       and not exists (select 1 from public.vat_book_entry v where v.account_id = si.account_id and v.source_type = 'supplier_invoice'
                                                              and v.source_id = si.id and v.voided_at is null and v.book in ('issued', 'received', 'investment'))
     order by si.id;

    -- Y las emitidas contabilizadas que no están en el libro, por su base (la que dio ERP10). Solo con una venta en su asiento (grupo 7): la que
    -- solo lleva suplidos no es una operación, aunque su ficha traiga base, y ERP10 no la cuenta.
    return query
    select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
             'account_id', ci.account_id, 'company_id', ci.company_id, 'entry_id', j.id, 'book', 'issued', 'invoice_type', 'F1',
             'number', ci.number_text, 'issue_date', ci.issue_date, 'operation_date', ci.operation_date, 'party_id', ci.party_id,
             'counterpart_tax_id', n.nif, 'counterpart_name', ci.customer->>'nombre', 'counterpart_country', n.pais,
             'operation_key', '01', 'tax_base', ci.base, 'tax_amount', i.cuota, 'total', ci.base + i.cuota,
             'withholding_amount', coalesce(nullif(ci.withholding_amount, 0), a.ret, 0),
             'deductible_later', false, 'reverse_charge', false, 'investment_good', false,
             'source_type', 'customer_invoice', 'source_id', ci.id))).*
      from public.customer_invoice ci
      join public.journal_entry j on j.id = ci.entry_id and j.status = 'validado' and j.voided_at is null
      left join public.customer_fiscal cf on cf.party_id = ci.party_id and cf.account_id = ci.account_id
      cross join lateral public._conta_347_nif(ci.customer->>'nif', cf.country_code) n
      cross join lateral (select coalesce(ci.tax, 0) + coalesce(ci.surcharge_amount, 0) as cuota) i
      cross join lateral (select sum(abs(jl.credit - jl.debit)) as ret from public.journal_line jl join public.company_account c on c.id = jl.company_account_id
                           where jl.entry_id = j.id and c.code like '473%') a
     where ci.account_id = v_acc and ci.company_id = p_company and ci.status = 'emitida' and coalesce(ci.base, 0) <> 0
       and exists (select 1 from public.journal_line jl join public.company_account c on c.id = jl.company_account_id where jl.entry_id = j.id and c.code like '7%')
       and extract(year from coalesce(ci.operation_date, ci.issue_date)) = p_year
       and not exists (select 1 from public.vat_book_entry v where v.entry_id = j.id and v.voided_at is null and v.book in ('issued', 'received', 'investment'))
       and not exists (select 1 from public.vat_book_entry v where v.account_id = ci.account_id and v.source_type = 'customer_invoice'
                                                              and v.source_id = ci.id and v.voided_at is null and v.book in ('issued', 'received', 'investment'))
     order by ci.id;
    return;
  end if;

  -- ESTIMACIÓN, como estaba ----------------------------------------------------------------------------------------------------------------
  -- Los apuntes del año del 303, con el total (base + cuota + recargo; una autoliquidada, solo la base: el proveedor no cobra I.V.A.)
  -- y la retención del documento (la de la emitida de ERP10, la de la recibida) rellenos donde estimación los deja a NULL.
  return query
  select (jsonb_populate_record(v, jsonb_build_object(
           -- Las emitidas de ERP10 traen el país siempre «ES»: el de verdad, de las dos letras del NIF (un cliente de la UE va al 349, no al 347).
           'counterpart_country', case when v.source_type = 'conta_estimacion_emitida' and upper(left(v.counterpart_tax_id, 2)) ~ '^[A-Z]{2}$'
                                       then upper(left(v.counterpart_tax_id, 2)) else v.counterpart_country end,
           'total', case when v.book <> 'issued' and (v.reverse_charge or v.operation_key = '09') then v.tax_base   -- xnb8jd · como arriba
                         else coalesce(v.total, coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0)) end,
           'withholding_amount', coalesce(nullif(v.withholding_amount, 0), r.retencion, 0)))).*
    from public.conta_libro_apuntes_anio(p_company, p_year) v
    left join lateral (
      select case when v.source_type = 'conta_estimacion_emitida'
                  then (select e.retencion from public.conta_estimacion_emitida e where e.id = v.source_id and e.account_id = v_acc)
                  when v.source_type = 'supplier_invoice'
                  then (select si.withholding_amount from public.supplier_invoice si where si.id = v.source_id and si.account_id = v_acc)
             end as retencion) r on true;

  if not public._conta_303_estimacion(p_company) then return; end if;

  -- Las recibidas guardadas de estimación SIN I.V.A. (exentas: el 303 las deja fuera, el 347 las cuenta). Mismo día que el 303.
  return query
  select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
           'account_id', si.account_id, 'company_id', si.company_id, 'book', 'received', 'invoice_type', 'F1',
           'number', si.invoice_number, 'issue_date', si.invoice_date, 'received_date', f.dia,
           'counterpart_tax_id', si.issuer_tax_id, 'counterpart_name', si.issuer_name,
           'counterpart_country', case when upper(left(si.issuer_tax_id, 2)) ~ '^[A-Z]{2}$' then upper(left(si.issuer_tax_id, 2)) else 'ES' end,
           'operation_key', '01',
           'tax_base', s.signo * coalesce(si.tax_base_total, si.grand_total, 0), 'tax_amount', 0,
           'total', s.signo * coalesce(si.tax_base_total, si.grand_total, 0),
           'withholding_amount', s.signo * coalesce(si.withholding_amount, 0),
           'deductible_later', false, 'reverse_charge', false, 'investment_good', false,
           'source_type', 'supplier_invoice', 'source_id', si.id))).*
    from public.supplier_invoice si
    cross join lateral (select case when si.doc_kind = 'credit_note' then -1 else 1 end as signo) s
    cross join lateral (select case
             when exists (select 1 from public.conta_estimacion_erp10 x where x.account_id = si.account_id and x.company_id = si.company_id
                                                                          and x.tipo = 'recibida' and x.documento_id = si.id)
             then si.invoice_date
             else coalesce((select (l.llegada_en at time zone 'Europe/Madrid')::date from public.conta_estimacion_llegada l
                             where l.account_id = si.account_id and l.documento_id = si.id), si.invoice_date) end as dia) f
   where si.account_id = v_acc and si.company_id = p_company
     and si.discarded_at is null and si.status not in ('anulada', 'descartada')
     and coalesce(si.tax_total, 0) = 0
     and exists (select 1 from public.conta_estimacion_grupo g where g.account_id = si.account_id and g.company_id = si.company_id
                                                                 and g.documento = 'recibida' and g.documento_id = si.id)
     and not exists (select 1 from public.vat_book_entry v where v.account_id = si.account_id and v.source_type = 'supplier_invoice'
                                                            and v.source_id = si.id and v.voided_at is null)
     and extract(year from f.dia) = p_year
   order by si.id;
end $$;
revoke all on function public.conta_libro_apuntes_347(uuid, integer) from public, anon;
grant execute on function public.conta_libro_apuntes_347(uuid, integer) to authenticated;
