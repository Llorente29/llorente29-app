-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn-unir.sql
--
-- EMC3 · SOLO LEE. Los ocho clientes facturados que ERP10 tiene con otro N.I.F.: cómo están las dos fichas, por código de ERP10. Sin nombres ni N.I.F. (T11).
with par(codigo, p) as (values ('530', '46707570-7e9b-4110-8740-49f9affdd686'::uuid), ('711', '3f1d2c1e-ce96-4140-9a82-58ed0e93089e'), ('840', '8d24fe09-df4d-4283-bcdb-ec495de5b035'), ('948', '1e2c7b2f-9d85-4d7e-8e6b-497cda048aab'),
  ('985', 'e479e16c-bc5c-4a69-818e-08e51202f85f'), ('1244', '6bec7adc-6d7b-4698-be24-b5aa73e31756'), ('1353', 'f95892da-1718-47a0-88fb-dfa29986f6b4'), ('392', '88b0db26-418d-4efe-8af4-4ee27af75276')),
x as (
  select par.codigo, par.p, d.id did, d.party_id e, d.company_id cid, d.erp10, r.id rid, r.company_id rcid, r.codigo rcod, r.origen rorigen, y.tax_id pnif, y.archived_at parch, y.name pn,
         public._conta_nif_clave(coalesce(d.erp10->>'nif', c.tax_id)) enif, c.is_active
    from par join public.party y on y.id = par.p and y.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
    left join public.conta_despacho_empresa d on d.account_id = y.account_id and d.codigo = par.codigo left join public.company c on c.id = d.company_id
    left join public.conta_despacho_empresa r on r.account_id = y.account_id and r.party_id = par.p)
select clave, valor from (
  select 0 n, 0 k, 'parejas' clave, count(*)::text valor from x
  union all
  -- Un número por pareja, de una cifra cada cosa.
  select codigo::int, 1, codigo || ' · fila de ERP10, su ficha, su empresa, empresa activa, fila del cliente, con empresa, con código, ficha archivada', concat('1', (did is not null)::int, (e is not null)::int, (cid is not null)::int, coalesce(is_active, false)::int,
      (rid is not null)::int, (rcid is not null)::int, (rcod is not null)::int, (parch is not null)::int) from x
  union all
  select codigo::int, 2, codigo || ' · clase de N.I.F. del cliente y de ERP10 (1 dni, 2 nie, 3 cif, 0 otra), a cuántas letras están y si el nombre es igual',
      concat('1', case public._conta_nif_clase(pnif) when 'dni' then 1 when 'nie' then 2 when 'cif' then 3 else 0 end, case public._conta_nif_clase(enif) when 'dni' then 1 when 'nie' then 2 when 'cif' then 3 else 0 end,
        (select count(*) from generate_series(1, 9) g where substr(public._conta_nif_clave(pnif), g, 1) is distinct from substr(enif, g, 1)), (public._conta_nombre_comparar(pn, erp10->>'nombre') = 'igual')::int) from x
  union all
  select codigo::int, 3, codigo || ' · de la ficha de ERP10: emitidas del despacho, fuentes de Bitrix24, clientes de GoCardless, líneas de cobro (de una cifra)',
      concat('1', least(9, (select count(*) from public.customer_invoice i where i.party_id = x.e)), least(9, (select count(*) from public.conta_crm_fuente f where f.party_id = x.e)),
        least(9, (select count(*) from public.conta_gc_cliente g where g.party_id = x.e)), least(9, (select count(*) from public.conta_linea l where l.party_id = x.e))) from x
  union all
  select codigo::int, 4, codigo || ' · emitidas del cliente que esperan (4T, con PDF)', (select count(*) from public.customer_invoice i left join public.conta_emitida_a_cliente h on h.emitida_id = i.id
      where i.party_id = x.p and i.status = 'emitida' and i.pdf_path is not null and i.issue_date between '2026-10-01' and '2026-12-31' and h.emitida_id is null and i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644'))::text from x
  union all
  select 9999, 1, 'filas del despacho sin cliente, sin empresa y sin código', count(*)::text from public.conta_despacho_empresa where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and party_id is null and company_id is null and codigo is null
  union all
  select 9999, 2, 'emitidas que pasarían solas ahora, de estos ocho', count(*)::text from public.conta_emitidas_a_clientes_pendientes(50) q join public.customer_invoice i on i.id = q.emitida_id join x on x.p = i.party_id
  union all
  select 9999, 3, 'emitidas que pasarían solas ahora, todas (hasta 50)', count(*)::text from public.conta_emitidas_a_clientes_pendientes(50)
  union all
  select 9999, 4, 'códigos ya en la ficha a la que se factura', count(*) filter (where e = p)::text from x
  union all
  select 9999, 5, 'huella de los N.I.F. de la cuenta (no cambia)', md5(string_agg(id::text || coalesce(tax_id, ''), ',' order by id)) from public.party where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
  union all
  select 9999, 6, 'huella de los N.I.F. de las empresas (no cambia)', md5(string_agg(id::text || coalesce(tax_id, ''), ',' order by id)) from public.company where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
) t order by n, k;
