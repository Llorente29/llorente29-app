-- scripts/conta/produccion/cuentas/claude-project-thread-yuvo75.sql
--
-- EMC7 · Las emitidas de QBO del 01/10/2026 en adelante que vinieron de ERP10, y qué pasa con cada una en los libros de su cliente. SOLO LEE. Solo
-- recuentos (T11), siempre las mismas filas. La misma regla que conta_emitida_a_cliente_apuntar y _conta_emitida_espera_a_cegid con EMC7 (que aún no está al medir el antes).
with emi as materialized (
  select i.id, i.account_id, i.company_id, i.party_id, i.fiscal_year ano, i.issue_date f, i.number n, i.total, i.pdf_path is not null pdf, i.base, i.tax, i.entry_id,
         coalesce(split_part(substring(i.number_text from '([0-9]+/[0-9]+)$'), '/', 1), i.series_code) serie, public._conta_nif_clave(i.customer->>'nif') nif
    from public.customer_invoice i
   where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.origin = 'traida' and i.doc_type = 'factura' and i.status = 'emitida' and i.issue_date between '2026-10-01' and '2026-12-31' and not coalesce(i.import_repeated, false)),
cas as materialized (
  select e.*, c.id cli
    from emi e left join public.company c on c.account_id = e.account_id and c.is_active and c.id <> e.company_id and c.id = coalesce(
           (select d.company_id from public.conta_despacho_empresa d where d.account_id = e.account_id and d.party_id = e.party_id and d.company_id is not null limit 1),
           (select case when count(*) = 1 then (array_agg(x.id))[1] end from public.company x where x.account_id = e.account_id and length(e.nif) >= 8 and public._conta_nif_clave(x.tax_id) = e.nif))),
rec as materialized (
  select s.id, s.company_id, public._conta_numero_final(s.invoice_number) n, split_part(substring(s.invoice_number from '([0-9]+/[0-9]+)$'), '/', 1) serie, s.invoice_date f, abs(s.grand_total) total
    from public.supplier_invoice s left join public.supplier p on p.id = s.supplier_id
   where s.company_id in (select cli from cas) and s.discarded_at is null and s.status not in ('anulada', 'descartada')
     and public._conta_nif_clave(coalesce(p.tax_id, s.issuer_tax_id, s.reading->'factura'->'proveedor'->>'nif')) = (select public._conta_nif_clave(tax_id) from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4')),
vis as materialized (
  select d.company_id, d.factura, d.fecha, abs(d.importe) imp, nullif(btrim(d.tercero), '') is null sin_nombre, upper(d.tercero) like '%' || upper(split_part(regexp_replace(e.legal_name, '[^[:alnum:]]+', ' ', 'g'), ' ', 1)) || '%' qbo
    from (select company_id, factura, tercero, importe, fecha from public.conta_erp10_traida_libros_doc where tipo in ('recibida', 'otro_gasto') and estado in ('espera', 'retenido', 'descartado')
          union all select company_id, factura, tercero, importe, fecha from public.conta_erp10_traida_sola_doc where estado in ('espera', 'retenido', 'descartado')) d
    cross join public.company e where e.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.company_id in (select cli from cas)),
fin as materialized (
  select k.*, r.n = k.n and abs(r.total - abs(k.total)) <= 0.02 igual, r.id rid, r.f rf,
         exists (select 1 from vis d where d.company_id = k.cli and extract(year from coalesce(d.fecha, k.f)) = 2026
                   and (public._conta_numero_final(d.factura) = k.n and (d.qbo or d.imp in (abs(k.total), abs(k.base + k.tax)))
                        or d.imp in (abs(k.total), abs(k.base + k.tax)) and (d.sin_nombre or d.qbo) and abs(coalesce(d.fecha, k.f) - k.f) <= 45
                           and not exists (select 1 from public.customer_invoice o where o.company_id = k.company_id and o.id <> k.id and o.status <> 'borrador' and o.number = public._conta_numero_final(d.factura)
                                             and o.fiscal_year = k.ano and (o.party_id = k.party_id or public._conta_nif_clave(o.customer->>'nif') = k.nif)))) cegid,
         -- Está en Cegid y sus libros no se han leído bien en día y medio, o su última alta está a medias.
         (exists (select 1 from public.conta_despacho_empresa e where e.company_id = k.cli and nullif(btrim(e.codigo), '') is not null)
            or exists (select 1 from public.conta_erp10_salida_empresa e where e.company_id = k.cli and nullif(btrim(e.codigo_erp10), '') is not null)
            or exists (select 1 from public.conta_estimacion_erp10 e where e.company_id = k.cli))
          and (coalesce(greatest((select t.ultima_bien_en from public.conta_erp10_traida_libros t where t.company_id = k.cli), (select t.ultima_bien_en from public.conta_erp10_traida_sola t where t.company_id = k.cli)), '-infinity') < now() - interval '36 hours'
               or coalesce((select b.estado from public.conta_alta_bloque_item b where b.company_id = k.cli order by b.creado_en desc limit 1), '') in ('pendiente', 'en_curso', 'fallo')) sin_leer,
         (select count(*) from rec r2 where r2.company_id = k.cli and r2.n = k.n and abs(r2.total - abs(k.total)) <= 0.02 and extract(year from r2.f) = 2026) veces
    from cas k
    left join lateral (
      select r.* from rec r
       where r.company_id = k.cli
         and (r.n = k.n and extract(year from coalesce(r.f, k.f)) = 2026 and coalesce(r.serie, k.serie) in (k.serie, '2026')
              or abs(r.total - abs(k.total)) <= 0.02 and coalesce(r.f, k.f) between k.f - 45 and k.f + 45
                 and not exists (select 1 from public.conta_emitida_a_cliente h where h.recibida_id = r.id and h.estado in ('nueva', 'pdf_puesto', 'ya_estaba'))
                 and (coalesce(r.f, k.f) between k.f - 3 and k.f + 3
                      or not exists (select 1 from public.customer_invoice o where o.company_id = k.company_id and o.id <> k.id and o.status <> 'borrador' and o.number = r.n and abs(abs(o.total) - r.total) <= 0.02
                                        and o.fiscal_year = extract(year from coalesce(r.f, k.f)) and (o.party_id = k.party_id or public._conta_nif_clave(o.customer->>'nif') = k.nif))))
       order by (r.n = k.n and abs(r.total - abs(k.total)) <= 0.02) desc nulls last, r.id limit 1) r on true)
select clave, valor from (
  select 1 o, 'facturas de QBO que vinieron de ERP10' clave, count(*)::text valor from fin
  union all select 2, 'sin su PDF', count(*) filter (where not pdf)::text from fin
  union all select 3, 'con el cliente en Sumied', count(cli)::text from fin
  union all select 4, 'el cliente ya la tiene', count(*) filter (where igual)::text from fin
  union all select 5, 'de esas, apuntada antes del 01/10', count(*) filter (where igual and rf < '2026-10-01')::text from fin
  union all select 6, 'en duda: una parecida', count(*) filter (where rid is not null and not igual)::text from fin
  union all select 7, 'en duda: está en Cegid', count(*) filter (where rid is null and cegid)::text from fin
  union all select 8, 'el cliente no la tiene', count(*) filter (where cli is not null and rid is null and not cegid)::text from fin
  union all select 11, 'de todas las de clientes en Sumied, esperan a leer Cegid', count(*) filter (where cli is not null and sin_leer)::text from fin
  union all select 9, 'de esas, con suplidos', count(*) filter (where cli is not null and rid is null and not cegid and total - base - tax > 0.01)::text from fin
  union all select 10, 'dos veces en el mismo cliente', count(*) filter (where veces > 1)::text from fin
) t order by o;
