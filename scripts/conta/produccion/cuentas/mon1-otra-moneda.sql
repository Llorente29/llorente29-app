-- scripts/conta/produccion/cuentas/mon1-otra-moneda.sql
--
-- MON1 · una factura en otra moneda y las de OpenAI de QBO · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
--   1. La ficha de OpenAI: su país y su clase de NIF (ES → US, de fuera).
--   2. Las facturas de OpenAI de QBO que esperan: número y total en euros (0025 a 18,59; la 0024 aparece con 18,31; la 0026 y la 0027 siguen con lo que pone el papel).
--   3. Las que dicen que están en dólares y las que ya tienen sus euros (antes no existe la tabla).
--   4. Asientos de factura contra la subcuenta de OpenAI desde el 02/10/2026: ninguno. La tanda no contabiliza.
--   5. El 303 de los siete trimestres presentados de las cuatro empresas que comparten la ficha: no se mueve ni una casilla.
--   6. El 347 y el 349 de 2025 y de los tres primeros trimestres de 2026 de esas cuatro: igual.
-- En staging no están esas empresas: entonces no hay nada que medir.
with cuatro(id) as (select c.id from public.company c where c.id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', '3cf06a42-47eb-4f94-a1c5-aa8dd0916ced', 'c9153aee-0600-4191-ba00-fd2b3b7dd350', 'ff1d2194-c180-4b03-8342-9f7204e53162')),
tri(y, p) as (values (2025, '1T'), (2025, '2T'), (2025, '3T'), (2025, '4T'), (2026, '1T'), (2026, '2T'), (2026, '3T'))
select clave, coalesce(valor, 'no está aquí') valor from (
  -- quieta: una ficha por su id
  select 1 o, 'La ficha de OpenAI: país y NIF' clave, (select concat_ws(' · ', s.country_code, coalesce(s.tax_id_type, 'sin decir')) from public.supplier s where s.id = 'c6075f48-5dec-410b-9cb2-ea44adb425b0') valor
  union all
  -- quieta: facturas de un proveedor de una empresa, hasta la 0027
  select 2, 'QBO, sus facturas de OpenAI que esperan', (select string_agg(right(v.invoice_number, 4) || ' ' || v.grand_total, ' · ' order by v.invoice_number) from public.supplier_invoice v
     where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.supplier_id = 'c6075f48-5dec-410b-9cb2-ea44adb425b0' and v.source = 'ocr' and v.invoice_number <= '826035E6-0027')
  union all
  -- quieta: facturas de un proveedor de una empresa, hasta la 0027
  select 3, 'De esas, en dólares y con sus euros', (select case when to_regclass('public.conta_recibida_moneda') is null then '0 · 0' else (xpath('//r/text()', query_to_xml(
     $q$select count(*) filter (where m.currency = 'USD') || ' · ' || count(m.euros_set_at) r from public.conta_recibida_moneda m join public.supplier_invoice v on v.id = m.invoice_id
         where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.supplier_id = 'c6075f48-5dec-410b-9cb2-ea44adb425b0'$q$, false, true, '')))[1]::text end)
  union all
  -- quieta: una subcuenta y sus asientos creados antes del corte, o los de esas facturas
  select 4, 'Facturas de OpenAI contabilizadas desde el 02/10/2026', (select count(*) from public.journal_entry e join public.journal_line l on l.entry_id = e.id join public.company_account a on a.id = l.company_account_id
     where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and a.code = '40000033' and l.credit > 0 and e.entry_date >= date '2026-10-02' and e.status in ('propuesto', 'borrador', 'validado'))::text
  union all
  -- quieta: trimestres presentados, que no se tocan
  select 5, 'El 303 presentado de las cuatro empresas', (select md5(string_agg(concat(c.id, t.y, t.p, x.v), ';' order by c.id, t.y, t.p)) from cuatro c cross join tri t
     cross join lateral (select string_agg(z.caja || '=' || coalesce(z.valor, 0), ',' order by z.caja) v from public._conta_303_libro_por_casilla(c.id, t.y, t.p) z) x)
  union all
  -- quieta: 2025 y lo de antes del 01/10/2026, presentado
  select 6, 'El 347 y el 349 de lo presentado', (select md5(string_agg(coalesce(x.v, '') || coalesce(w.v, ''), ';' order by c.id)) from cuatro c
     cross join lateral (select string_agg(concat_ws('|', z.source_id, z.nif, z.total, z.clave, z.fuera), ',' order by z.source_id, z.total, z.nif) v from (select * from public._conta_347_clasificados(c.id, 2025) union all select * from public._conta_347_clasificados(c.id, 2026)) z where z.dia < date '2026-10-01') x
     cross join lateral (select string_agg(concat_ws('|', z.doc, z.base, z.clave, z.nif_ue), ',' order by z.doc, z.base) v from tri t cross join lateral public._conta_349_lineas(c.id, t.y, t.p) z) w)
) t order by o;
