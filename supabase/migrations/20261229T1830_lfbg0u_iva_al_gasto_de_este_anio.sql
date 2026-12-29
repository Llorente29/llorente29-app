-- supabase/migrations/20261229T1830_lfbg0u_iva_al_gasto_de_este_anio.sql
--
-- QUIÉN SE DEDUCE EL IVA DE SUS COMPRAS, POR LO QUE HACE ESTE AÑO (29/12).
--   1. _conta_estimacion_recibida_segura frena la factura de quien lleva el IVA al gasto en la mayoría de sus compras, contando juntos este año y el anterior. Quien
--      estuvo en recargo en 2025 y en 2026 se lo deduce todo (el 1057: 24 de 24) quedaba frenado, y con él la 2026/1/2565 (72,60 €).
--      Ahora no se le frena si el año de la factura ya tiene en Cegid cinco compras con IVA o más y ninguna de ese año, tampoco de las marcadas en Sumied, lo lleva
--      al gasto ni en recargo. Las que no llevan IVA no cuentan para las cinco. Todo lo demás frena igual que hasta hoy. Medido: solo cambia el 1057.
--   2. Las dos facturas del despacho del 1522 que Sumied guardó sola el 24/12, antes de esa regla (2026/1/625 y 2026/1/675, 12,60 € de IVA cada una): ese cliente
--      lleva el IVA al gasto (38 de 39 compras de 2026 en Cegid, y las tres del despacho). Se quedan en sus libros con el IVA al gasto: 25,20 € que no se deducen.
-- Del 4T, sin presentar. Nada anterior al 01/10/2026. Nada se envía a nadie. Nada en el camino del pedido.
--
-- cambia: _conta_estimacion_recibida_segura y dos filas de supplier_invoice · prueba: supabase/staging/sql/20261229_lfbg0u_iva_al_gasto_de_este_anio_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261229T1830_lfbg0u_iva_al_gasto_de_este_anio.down.sql (lo que ya se haya guardado se queda).

select public._respaldar_funcion('public._conta_estimacion_recibida_segura(uuid)', '20261229T1830_lfbg0u_iva_al_gasto_de_este_anio');

do $$
declare
  d text := pg_get_functiondef('public._conta_estimacion_recibida_segura(uuid)'::regprocedure);
  de constant text := '
  if not v_ticket /* REV2: su IVA ya va al gasto */ and coalesce(v.tax_total, 0) <> 0 and (v_no_deduce';
  a constant text := '
  -- El que este año se lo deduce todo, aunque el anterior no (dejó el recargo): cinco compras con IVA o más de este año en Cegid, y ninguna al gasto, allí ni aquí.
  if v_no_deduce then
    v_no_deduce := exists (select 1 from public.conta_estimacion_erp10_tipo t where t.company_id = v.company_id and t.ejercicio = extract(year from v.invoice_date)::int and (t.iva_gasto is not null or t.recargo_eq))
      or exists (select 1 from public.supplier_invoice i where i.company_id = v.company_id and i.id <> v.id and i.vat_non_deductible and i.vat_non_deductible_reason is distinct from ''ticket_sin_nif''
                    and i.discarded_at is null and extract(year from i.invoice_date) = extract(year from v.invoice_date))
      or (select count(*) from public.conta_estimacion_erp10_tipo t
            join public.conta_estimacion_erp10 x on x.company_id = t.company_id and x.tipo = ''recibida'' and x.ejercicio = t.ejercicio and x.actividad = t.actividad and x.numero = t.numero
            join public.supplier_invoice i on i.id = x.documento_id and coalesce(i.tax_total, 0) <> 0
           where t.company_id = v.company_id and t.ejercicio = extract(year from v.invoice_date)::int) < 5;
  end if;' || de;
begin
  if length(d) - length(replace(d, de, '')) <> length(de) then raise exception '_conta_estimacion_recibida_segura no es la que se midió.' using errcode = 'P0001'; end if;
  execute replace(d, de, a);
end $$;

do $$
declare
  c constant uuid := '9d81ced2-99b4-4ac3-9862-a6e23d5fb379'; v public.supplier_invoice; n int := 0;
begin
  -- En una base sin estas facturas (staging) no hay nada que hacer.
  if not exists (select 1 from public.supplier_invoice where id = 'a56041bc-c279-4184-b951-595c76702402') then return; end if;
  if (select 2 * count(*) filter (where t.iva_gasto is not null or t.recargo_eq) <= count(*) from public.conta_estimacion_erp10_tipo t where t.company_id = c and t.ejercicio = 2026) then
    raise exception 'El 1522 ya no lleva el IVA al gasto.' using errcode = 'P0001'; end if;
  for v in select * from public.supplier_invoice where id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8') order by invoice_number for update loop
    if v.company_id <> c or v.tax_total <> 12.60 or v.grand_total <> 63.60 or v.invoice_number not in ('2026/1/625', '2026/1/675') or v.vat_non_deductible
       or not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
       or exists (select 1 from public.conta_estimacion_erp10 x where x.company_id = c and x.tipo = 'recibida' and x.documento_id = v.id)
       or exists (select 1 from public.conta_erp10_recibida_cola q where q.invoice_id = v.id) then
      raise exception 'La % del 1522 no está como se midió.', v.invoice_number using errcode = 'P0001'; end if;
    update public.supplier_invoice set vat_non_deductible = true, vat_non_deductible_reason = 'otro', updated_at = now(),
           vat_non_deductible_note = 'Este cliente no se deduce el IVA de sus compras: va al gasto, como en Cegid' where id = v.id;
    insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
    values (v.account_id, v.id, 'Sumied (corregido el 29/12)', 'guardar', jsonb_build_array(jsonb_build_object('campo', 'iva_no_deducible',
            'antes', jsonb_build_object('no_deducible', v.vat_non_deductible, 'motivo', v.vat_non_deductible_reason, 'texto', v.vat_non_deductible_note),
            'ahora', jsonb_build_object('no_deducible', true, 'motivo', 'otro', 'texto', 'Este cliente no se deduce el IVA de sus compras: va al gasto, como en Cegid'))));
    n := n + 1;
  end loop;
  if n <> 2 or (select count(*) from public.supplier_invoice i where i.id in ('a56041bc-c279-4184-b951-595c76702402', 'd1bedb95-6911-492b-9dc5-c5577b9880b8') and public._conta_iva_al_gasto(i.id) = 12.60) <> 2 then
    raise exception 'Las dos del 1522 no han quedado con su IVA al gasto.' using errcode = 'P0001'; end if;
end $$;
