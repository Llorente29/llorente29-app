-- scripts/conta/produccion/cuentas/347-lo-traido-z4r10c.sql
--
-- 347 · Lo traído de ERP10 con su N.I.F. (1000) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE.
-- Solo recuentos y huellas (T11: ni nombres, ni N.I.F., ni importes).
--   1. El 347 por empresa y año: cuántos se declaran (A compras · B ventas) y cuántos apuntes quedan sin N.I.F. Con la tanda, QBO 2026 pasa de
--      0 a 25 (7 · 18) y de 3.286 sin N.I.F. a 4 («CLIENTES VARIOS»).
--   2. La huella de los declarados de QBO, 2026, «clave|N.I.F.|céntimos» (sha-256, 16 hex), como la saca de ERP10 la sonda soc347
--      (scripts/conta/erp10/prueba-soc347-99999.ts). ERP10 el 22/12: ventas c9eca89123e78263; compras
--      63a2847110c07fc4, que todavía no casa: faltan en Sumied facturas de compra de 2026, que van en otra tanda.
--   3. El libro de I.V.A. de esas empresas, lo que había el 22/12 a las 20:00: la tanda no lo toca.
with e as materialized (
  select v.company_id, extract(year from v.issue_date)::int as anio, count(*) as lineas, sum(v.tax_base) as base, sum(v.tax_amount) as cuota
    from public.vat_book_entry v where v.voided_at is null and v.issue_date >= date '2024-01-01' and v.created_at < timestamptz '2026-12-22 19:00+00' group by 1, 2
), a as materialized (
  select e.company_id, e.anio, x.clave, x.nif, x.fuera, x.total
    from e cross join lateral public._conta_347_clasificados(e.company_id, e.anio) x where extract(year from x.dia) = e.anio
), d as materialized (
  select company_id, anio, clave, nif, round(sum(total) * 100)::bigint as cent from a where fuera is null group by 1, 2, 3, 4
)
select clave, valor from (
  -- quieta: un 347 solo cambia si entra una factura de un tercero nuevo por encima del límite mientras corre la tanda
  select 1 o, 'empresa ' || left(e.company_id::text, 8) || ' · 347 de ' || e.anio || ' · declarados A · B · apuntes sin NIF · con retención' clave,
         (select count(*) from d where d.company_id = e.company_id and d.anio = e.anio and d.clave = 'A' and abs(d.cent) > 300506) || ' · ' ||
         (select count(*) from d where d.company_id = e.company_id and d.anio = e.anio and d.clave = 'B' and abs(d.cent) > 300506) || ' · ' ||
         (select count(*) from a where a.company_id = e.company_id and a.anio = e.anio and a.fuera = 'sin_nif') || ' · ' ||
         (select count(*) from a where a.company_id = e.company_id and a.anio = e.anio and a.fuera = 'con_retencion') valor
    from e
  union all
  select 2, 'QBO · 347 de 2026 · huella de los declarados ' || k.clave,
         coalesce((select left(encode(sha256(convert_to(string_agg(lower(d.clave) || '|' || d.nif || '|' || d.cent, E'\n'
                                              order by (lower(d.clave) || '|' || d.nif || '|' || d.cent) collate "C"), 'UTF8')), 'hex'), 16)
                     from d where d.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and d.anio = 2026 and d.clave = k.clave and abs(d.cent) > 300506), 'ninguno')
    from (values ('A'), ('B')) k(clave)
  union all
  select 3, 'empresa ' || left(e.company_id::text, 8) || ' · libro de I.V.A. de ' || e.anio || ' · líneas · huella de base y cuota',
         e.lineas || ' · ' || left(md5(e.base || '|' || e.cuota), 8) from e
) z order by o, clave;
