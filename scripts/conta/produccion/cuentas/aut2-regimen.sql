-- scripts/conta/produccion/cuentas/aut2-regimen.sql
--
-- AUT2 · el régimen de la ficha de cada autónomo frente a lo que dice ERP10 y a lo que ya hay en Sumied · SOLO LEE y solo saca números.
-- ERP10 (conexión) dice directa o módulos (TipoContabilidad 1 o 2, guardado en el semáforo); normal o simplificada no lo dice ningún campo.
with emp as materialized (
  select c.id, c.account_id, c.is_active, c.created_at, coalesce(t.tax_regime, 'sin_poner') regimen, t.vat_period, t.sii, t.vat_cash_basis caja, t.vat_surcharge recargo,
         t.vat_prorata prorrata, t.tax_territory, t.vat_scheme_code, coalesce(t.tax_forms, '{}') forms, c.fiscal_city, c.fiscal_province,
         upper(regexp_replace(coalesce(c.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) nif
    from public.company c left join public.company_tax_profile t on t.company_id = c.id
   where c.account_id <> '00000000-0000-0000-0000-000000000001'
     and upper(regexp_replace(coalesce(c.tax_id, ''), '[^A-Za-z0-9]', '', 'g')) ~ '^([0-9XYZKLM][0-9]{7}[A-Z])$'
), sem as materialized (
  select distinct on (e.id) e.id, s.codigo, s.tipo_contabilidad tipo, s.lectura -> 'evidencias' ev, (s.lectura -> 'actividad' ->> 'tramo')::int tramo
    from emp e join public.conta_semaforo_autonomo s on s.account_id = e.account_id
     and (upper(regexp_replace(coalesce(s.nif, ''), '[^A-Za-z0-9]', '', 'g')) = e.nif
          or s.codigo = (select ac.external_account_id from public.account_connector ac join public.connector k on k.id = ac.connector_id
                          where ac.company_id = e.id and ac.scope = 'company' and k.code = 'erp10' limit 1))
   order by e.id, s.tipo_contabilidad nulls last, s.leido_en desc nulls last
), item as materialized (
  select distinct on (i.company_id) i.company_id id, i.regimen, i.codigo, b.ok_por from public.conta_alta_bloque_item i join public.conta_alta_bloque b on b.id = i.lote_id
   where i.company_id is not null order by i.company_id, i.id
), ren as materialized (
  select distinct on (e.id) e.id, a.datos ->> 'actividad' actividad from emp e join public.conta_renta_anterior a on a.account_id = e.account_id and a.nif = e.nif
   order by e.id, a.ejercicio desc
), ven as materialized (
  select e.id, sum(f.base) filter (where extract(year from f.issue_date) = 2025) v25, sum(f.base) filter (where extract(year from f.issue_date) = 2026) v26
    from emp e join public.customer_invoice f on f.company_id = e.id where f.status not in ('borrador', 'anulada') group by 1
), mf as materialized (
  select company_id id, bool_or(modelo = '130') m130, bool_or(modelo = '131') m131, bool_or(origen = 'erp10') de_erp10 from public.conta_modelo_fraccionado where estado = 'presentado' group by 1
), act as materialized (
  select company_id id, bool_or(vat_regime = 'recargo_equivalencia') recargo from public.company_activity group by 1
), j as materialized (
  select e.*, s.tipo, s.codigo, s.ev, s.tramo, i.regimen pedido, i.ok_por, r.actividad renta, v.v25, v.v26, mf.m130, mf.m131, mf.de_erp10, act.recargo act_recargo,
         case when s.tipo is null then 'no_se_sabe'
              when s.tipo = 1 and e.regimen in ('directa_simplificada', 'directa_normal') or s.tipo = 2 and e.regimen = 'objetiva' then 'coincide' else 'no_coincide' end erp10
    from emp e left join sem s using (id) left join item i using (id) left join ren r using (id) left join ven v using (id) left join mf using (id) left join act using (id)
)
select clave, valor::text from (
  select 1 o, 'Personas físicas' clave, count(*)::text valor from j
  union all select 2, 'ERP10 dice directa (1)', count(*)::text from j where tipo = 1
  union all select 3, 'ERP10 dice módulos (2)', count(*)::text from j where tipo = 2
  union all select 4, 'ERP10 dice otra cosa (3, 4…)', count(*)::text from j where tipo not in (1, 2)
  union all select 5, 'Sin lectura de ERP10', count(*)::text from j where tipo is null
  union all select 6, 'Directa o módulos: coincide con la ficha', count(*)::text from j where erp10 = 'coincide'
  union all select 7, 'Directa o módulos: no coincide', count(*)::text from j where erp10 = 'no_coincide'
  union all select 8, 'Códigos de los que no coinciden', coalesce(string_agg(coalesce(codigo, '?') || '=' || tipo || '/' || regimen, ' ' order by codigo), '-') from j where erp10 = 'no_coincide'
  union all select 9, 'Sin régimen puesto: código, y lo que dice ERP10', coalesce(string_agg(coalesce(codigo, 'sin código') || '=' || coalesce(tipo::text, 'nada'), ' '), '-') from j where regimen = 'sin_poner'
  union all select 10, 'Sin lectura de ERP10: con código en la conexión', count(*)::text from j where tipo is null and exists (select 1 from public.account_connector ac where ac.company_id = j.id and ac.external_account_id ~ '^[0-9]+$')
  union all select 11, 'Entraron por el alta en bloque', count(*)::text from j where pedido is not null
  union all select 12, 'De esos, pedidos en simplificada', count(*)::text from j where pedido = 'simplificada'
  union all select 13, 'De esos, pedidos en normal', count(*)::text from j where pedido = 'normal'
  union all select 14, 'De esos, sin elegir por defecto (tramo 6)', count(*)::text from j where pedido is not null and tramo = 6
  union all select 15, 'Personas que confirmaron las altas en bloque', count(distinct ok_por)::text from j where pedido is not null
  union all select 16, 'Ventas de 2025 de más de 600.000 € (normal obligada en 2026)', count(*)::text from j where v25 > 600000
  union all select 17, 'Sus códigos y régimen', coalesce(string_agg(coalesce(codigo, '?') || '=' || regimen, ' '), '-') from j where v25 > 600000
  union all select 18, 'Ventas de 2026 de más de 600.000 € (normal obligada en 2027)', count(*)::text from j where v26 > 600000
  union all select 19, 'Con ventas de 2025 en Sumied', count(*)::text from j where v25 > 0
  union all select 20, 'Con Renta anterior cargada', count(*)::text from j where exists (select 1 from ren where ren.id = j.id)
  union all select 21, 'Renta anterior: directa', count(*)::text from j where renta = 'directa'
  union all select 22, 'Renta anterior: módulos', count(*)::text from j where renta = 'objetiva'
  union all select 23, 'Renta anterior: módulos y ficha en directa', count(*)::text from j where renta = 'objetiva' and regimen like 'directa%'
  union all select 24, 'Sus códigos', coalesce(string_agg(coalesce(codigo, '?'), ' '), '-') from j where renta = 'objetiva' and regimen like 'directa%'
  union all select 25, 'Con 130 presentado en Sumied', count(*)::text from j where m130
  union all select 26, 'Con 131 presentado en Sumied', count(*)::text from j where m131
  union all select 27, 'Con pago fraccionado traído de ERP10', count(*)::text from j where de_erp10
  union all select 28, 'Exportaciones SDMEST importadas', count(*)::text from public.conta_erp10_empresa_importada where aplicacion = 'estimacion'
  union all select 30, 'Autónomos en la lista leída de ERP10: tipo y cuántos', coalesce(string_agg(t || ':' || n, ' ' order by t), '-') from (select coalesce(tipo_contabilidad::text, 'sin leer') t, count(*) n from public.conta_semaforo_autonomo group by 1) z
  union all select 40, 'I.V.A. mensual en la ficha', count(*)::text from j where vat_period <> 'quarterly'
  union all select 41, 'SII en la ficha', count(*)::text from j where sii
  union all select 42, 'Territorio distinto de península', count(*)::text from j where tax_territory <> 'peninsula_baleares'
  union all select 43, 'Sin provincia en la ficha', count(*)::text from j where coalesce(fiscal_province, '') = ''
  union all select 44, 'ERP10 tiene ventas o facturas en criterio de caja propio y la ficha no', count(*)::text from j where ev ? 'caja' and not coalesce((ev -> 'caja' ->> 'solo_proveedor')::boolean, false) and not coalesce(caja, false)
  union all select 45, 'Sus códigos', coalesce(string_agg(codigo, ' '), '-') from j where ev ? 'caja' and not coalesce((ev -> 'caja' ->> 'solo_proveedor')::boolean, false) and not coalesce(caja, false)
  union all select 46, 'ERP10 tiene gastos con prorrata y la ficha no', count(*)::text from j where ev ? 'prorrata' and not coalesce(prorrata, false)
  union all select 47, 'Sus códigos', coalesce(string_agg(codigo, ' '), '-') from j where ev ? 'prorrata' and not coalesce(prorrata, false)
  union all select 48, 'ERP10 tiene recargo de equivalencia y ni la ficha ni la actividad', count(*)::text from j where ev ? 'recargo' and not coalesce(recargo, false) and not coalesce(act_recargo, false)
  union all select 49, 'Sus códigos', coalesce(string_agg(codigo, ' '), '-') from j where ev ? 'recargo' and not coalesce(recargo, false) and not coalesce(act_recargo, false)
  union all select 50, 'ERP10 tiene retenciones de alquiler y la ficha no lleva el 115', count(*)::text from j where ev ? 'alquiler_paga' and not '115' = any (forms)
  union all select 51, 'ERP10 tiene retenciones de profesionales o sueldos y la ficha no lleva el 111', count(*)::text from j where (ev ? 'profesionales_paga' or ev ? 'trabajadores') and not '111' = any (forms)
  union all select 52, 'ERP10 tiene operaciones con la UE y la ficha no lleva el 349', count(*)::text from j where (ev ? 'ue_compras' or ev ? 'ue_ventas') and not '349' = any (forms)
  union all select 53, 'La ficha no lleva el 347', count(*)::text from j where not '347' = any (forms)
  union all select 54, 'Activas', count(*)::text from j where is_active
) x order by o;
