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
  select 1 o, 'Personas físicas' clave, count(*) valor from j
  union all select 2, 'ERP10 dice directa', count(*) from j where tipo = 1
  union all select 3, 'ERP10 dice módulos', count(*) from j where tipo = 2
  union all select 4, 'ERP10: directa o módulos, coincide con la ficha', count(*) from j where erp10 = 'coincide'
  union all select 5, 'ERP10: directa o módulos, no coincide', count(*) from j where erp10 = 'no_coincide'
  union all select 6, 'Alta en bloque en simplificada', count(*) from j where pedido = 'simplificada'
  union all select 7, 'Alta en bloque en normal', count(*) from j where pedido = 'normal'
  union all select 8, 'Más de 300.000 € el último año (tramo 6)', count(*) from j where tramo = 6
  union all select 9, 'Renta anterior con actividad en directa', count(*) from j where renta = 'directa'
  union all select 10, 'Renta anterior con actividad en módulos', count(*) from j where renta = 'objetiva'
  union all select 11, 'Paga alquiler con retención y la ficha no lleva el 115', count(*) from j where ev ? 'alquiler_paga' and not '115' = any (forms)
  union all select 12, 'De esos, activos', count(*) from j where is_active and ev ? 'alquiler_paga' and not '115' = any (forms)
  union all select 13, 'De esos, con alquiler de 2026', count(*) from j where is_active and coalesce((ev -> 'alquiler_paga' -> 'por_ejercicio' ->> '2026')::int, 0) > 0 and not '115' = any (forms)
  union all select 14, 'Paga a profesionales con retención en 2026 y la ficha no lleva el 111', count(*) from j where is_active and coalesce((ev -> 'profesionales_paga' -> 'por_ejercicio' ->> '2026')::int, 0) > 0 and not '111' = any (forms)
  union all select 15, 'Con sueldos en 2026 y la ficha no lleva el 111', count(*) from j where is_active and coalesce((ev -> 'trabajadores' -> 'por_ejercicio' ->> '2026')::int, 0) > 0 and not '111' = any (forms)
  union all select 16, 'Operaciones con la UE en 2026 y la ficha no lleva el 349', count(*) from j where is_active
     and coalesce((ev -> 'ue_compras' -> 'por_ejercicio' ->> '2026')::int, 0) + coalesce((ev -> 'ue_ventas' -> 'por_ejercicio' ->> '2026')::int, 0) > 0 and not '349' = any (forms)
  union all select 17, 'Fichas sin el 347', count(*) from j where not '347' = any (forms)
  union all select 18, 'Fichas sin provincia', count(*) from j where coalesce(fiscal_province, '') = ''
  -- El que no tiene régimen: de cuándo es y qué tiene dentro (sin decir quién es).
  union all select 20, 'Sin régimen puesto', count(*) from j where regimen = 'sin_poner'
  union all select 21, 'Sin régimen · alta (aaaammdd)', max(to_char(created_at, 'YYYYMMDD')::int) from j where regimen = 'sin_poner'
  union all select 22, 'Sin régimen · activa', count(*) from j where regimen = 'sin_poner' and is_active
  union all select 23, 'Sin régimen · asientos', (select count(*) from public.journal_entry x join j on j.id = x.company_id where j.regimen = 'sin_poner')
  union all select 24, 'Sin régimen · recibidas', (select count(*) from public.supplier_invoice x join j on j.id = x.company_id where j.regimen = 'sin_poner')
  union all select 25, 'Sin régimen · emitidas', (select count(*) from public.customer_invoice x join j on j.id = x.company_id where j.regimen = 'sin_poner')
  union all select 26, 'Sin régimen · en la misma cuenta que el resto', (select count(*) from j where regimen = 'sin_poner' and account_id = (select account_id from j group by 1 order by count(*) desc limit 1))
  -- Los códigos del despacho de lo que hay que mirar, uno por fila.
  union all select 1000 + row_number() over (order by codigo::int), 'Criterio de caja propio en ERP10 y no en la ficha · ' || row_number() over (order by codigo::int), codigo::int from j
     where codigo ~ '^[0-9]+$' and ev ? 'caja' and not coalesce((ev -> 'caja' ->> 'solo_proveedor')::boolean, false) and not coalesce(caja, false)
  union all select 2000 + row_number() over (order by codigo::int), 'Prorrata en ERP10 y no en la ficha · ' || row_number() over (order by codigo::int), codigo::int from j
     where codigo ~ '^[0-9]+$' and ev ? 'prorrata' and not coalesce(prorrata, false)
  union all select 3000 + row_number() over (order by codigo::int), 'Recargo en ERP10 y no en la ficha ni en la actividad · ' || row_number() over (order by codigo::int), codigo::int from j
     where codigo ~ '^[0-9]+$' and ev ? 'recargo' and not coalesce(recargo, false) and not coalesce(act_recargo, false)
  union all select 4000 + row_number() over (order by codigo::int), 'Alquiler de 2026 con retención y sin el 115 · ' || row_number() over (order by codigo::int), codigo::int from j
     where codigo ~ '^[0-9]+$' and is_active and coalesce((ev -> 'alquiler_paga' -> 'por_ejercicio' ->> '2026')::int, 0) > 0 and not '115' = any (forms)
) x order by o;
