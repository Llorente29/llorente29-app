-- supabase/migrations/20261229T1830_lfbg0u_iva_al_gasto_de_este_anio.sql
--
-- QUIÉN SE DEDUCE EL IVA DE SUS COMPRAS, POR LO QUE HACE ESTE AÑO (29/12).
-- _conta_estimacion_recibida_segura frena la factura de quien lleva el IVA al gasto en la mayoría de sus compras, contando juntos este año y el anterior. Quien
-- estuvo en recargo en 2025 y en 2026 se lo deduce todo (el 1057: 24 de 24) quedaba frenado, y con él la 2026/1/2565 (72,60 €).
-- Ahora no se le frena si el año de la factura ya tiene en Cegid cinco compras con IVA o más y ninguna de ese año, tampoco de las marcadas en Sumied, lo lleva
-- al gasto ni en recargo. Las que no llevan IVA no cuentan para las cinco. Todo lo demás frena igual que hasta hoy. Medido: solo cambia el 1057.
-- No toca ninguna factura: quita lo que frenaba esa, y la guarda el proceso de siempre, con sus comprobaciones. Nada anterior al 01/10/2026. Nada se envía a nadie. Nada en el camino del pedido.
--
-- cambia: _conta_estimacion_recibida_segura · prueba: supabase/staging/sql/20261229_lfbg0u_iva_al_gasto_de_este_anio_prueba.sql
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
