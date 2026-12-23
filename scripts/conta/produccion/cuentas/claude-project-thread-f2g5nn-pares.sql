-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn-pares.sql
--
-- EMC5 · SOLO LEE. Los cuatro clientes con dos códigos en ERP10: qué lleva cada código y si hay lo mismo en los dos. Por código, sin nombres ni N.I.F. (T11).
with par(par, codigo) as (values (1, '1006'), (1, '1020'), (2, '522'), (2, '1013'), (3, '1254'), (3, '1261'), (4, '96'), (4, '1096')),
x as (select par.par, par.codigo, d.id did, d.party_id, d.company_id cid, d.erp10 e, d.erp10_falta_desde falta, s.lectura l, s.leido_en, s.error, s.quitado_en, s.tipo_contabilidad tc, c.is_active, c.tax_id ctax
        from par left join public.conta_despacho_empresa d on d.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and d.codigo = par.codigo
        left join public.conta_semaforo_autonomo s on s.account_id = d.account_id and s.codigo = d.codigo left join public.company c on c.id = d.company_id),
a(y) as (values (2024), (2025), (2026)),
-- Lo de cada código en Sumied, por año.
r as (select x.par, x.codigo, s.supplier_id, public._conta_nif_clave(coalesce(p.tax_id, s.issuer_tax_id)) nif, public.conta_clave_numero(s.invoice_number) num, s.invoice_date f, s.grand_total t from x join public.supplier_invoice s on s.company_id = x.cid and s.discarded_at is null left join public.supplier p on p.id = s.supplier_id),
v as (select x.par, x.codigo, i.number_text num, i.issue_date f, i.total t from x join public.customer_invoice i on i.company_id = x.cid and i.status <> 'borrador')
select clave, valor from (
  select par p, codigo::int c, 1 k, 0 j, codigo || ' · en la lista, con empresa, activa, con cliente, falta en ERP10' clave, concat('1', (did is not null)::int, (cid is not null)::int, coalesce(is_active, false)::int, (party_id is not null)::int, (falta is not null)::int) valor from x
  union all select par, codigo::int, 2, 0, codigo || ' · alta', coalesce(to_char((e->>'alta')::date, 'YYYYMMDD'), '0') from x
  union all select par, codigo::int, 3, 0, codigo || ' · baja', coalesce(to_char((e->>'baja')::date, 'YYYYMMDD'), '0') from x
  union all select par, codigo::int, 4, 0, codigo || ' · contabilidad (1 general, 2 directa, 3 módulos, 0 ninguna), laboral, obligaciones, renta, facturación, facturación de servicios',
     concat('1', case e->>'contabilidad' when 'general' then 1 when 'directa' then 2 when 'modulos' then 3 else 0 end, ((e->>'laboral') = 'true')::int, ((e->>'obligaciones') = 'true')::int, ((e->>'renta') = 'true')::int, ((e->>'facturacion') = 'true')::int, ((e->>'facturacion_servicios') = 'true')::int) from x
  union all select par, codigo::int, 5, 0, codigo || ' · semáforo: leído, con error, quitado, tipo de contabilidad', concat('1', (leido_en is not null)::int, (error is not null)::int, (quitado_en is not null)::int, coalesce(tc, 9)) from x
  union all select par, codigo::int, 6, 0, codigo || ' · semáforo: ejercicio que mira', coalesce(l->'actividad'->>'ejercicio', '0') from x
  union all select par, codigo::int, 7, 0, codigo || ' · semáforo: movimientos', coalesce(l->'actividad'->>'movimientos', '0') from x
  union all select par, codigo::int, 8, 0, codigo || ' · semáforo: tramo de facturación', coalesce(l->'actividad'->>'tramo', '0') from x
  union all select par, codigo::int, 9, 0, codigo || ' · huella del nombre', md5(coalesce(upper(e->>'nombre'), '')) from x
  union all select par, codigo::int, 10, 0, codigo || ' · huella del N.I.F.', md5(coalesce(public._conta_nif_clave(e->>'nif'), '')) from x
  union all select x.par, x.codigo::int, 11, a.y, x.codigo || ' · recibidas de ' || a.y, (select count(*) from r where r.codigo = x.codigo and extract(year from r.f) = a.y)::text from x, a
  union all select x.par, x.codigo::int, 12, a.y, x.codigo || ' · emitidas de ' || a.y, (select count(*) from v where v.codigo = x.codigo and extract(year from v.f) = a.y)::text from x, a
  union all select x.par, x.codigo::int, 13, a.y, x.codigo || ' · asientos de ' || a.y, (select count(*) from public.journal_entry j where j.company_id = x.cid and j.voided_at is null and extract(year from j.entry_date) = a.y)::text from x, a
  union all select x.par, x.codigo::int, 14, 0, x.codigo || ' · último asiento', coalesce((select to_char(max(j.entry_date), 'YYYYMMDD') from public.journal_entry j where j.company_id = x.cid and j.voided_at is null and j.entry_date <= current_date), '0') from x
  union all select x.par, x.codigo::int, 15, 0, x.codigo || ' · última recibida', coalesce((select to_char(max(r.f), 'YYYYMMDD') from r where r.codigo = x.codigo and r.f <= current_date), '0') from x
  union all select x.par, 9998, 16, 0, 'pareja ' || x.par || ' · recibidas que están en los dos', (select count(*) from r r1 join r r2 on r2.par = r1.par and r2.codigo::int > r1.codigo::int and r2.nif = r1.nif and r2.num = r1.num and r2.t = r1.t where r1.par = x.par)::text from (select distinct par from x) x
  union all select x.par, 9999, 17, 0, 'pareja ' || x.par || ' · emitidas que están en los dos', (select count(*) from v r1 join v r2 on r2.par = r1.par and r2.codigo::int > r1.codigo::int and r2.num = r1.num and r2.f = r1.f and r2.t = r1.t where r1.par = x.par)::text from (select distinct par from x) x
) t order by p, c, k, j;
