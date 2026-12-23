-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn.sql
--
-- EMC2 · Lo que ha pasado Sumied (EMC1) y lo que queda para ERP10, de QBO (q) y de la autónoma (a). SOLO LEE. Solo recuentos (T11), siempre las mismas filas.
with emi as materialized (
  select case i.company_id when '58e574ec-012a-4483-9f5b-3501cc023ba4' then 'q' else 'a' end e, i.id, i.account_id, i.company_id, i.party_id, i.number_text num, i.total, h.estado, h.recibida_id
    from public.customer_invoice i left join public.conta_emitida_a_cliente h on h.emitida_id = i.id
   where i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and i.status = 'emitida' and i.pdf_path is not null and i.issue_date between '2026-10-01' and '2026-12-31'),
fin as materialized (
  select emi.*, d.codigo, d.company_id cli, d.erp10, d.erp10->>'baja' baja, d.erp10->>'contabilidad' conta, d.erp10_falta_desde falta,
         s.status sst, s.raw_document_url doc, s.supplier_id prov, s.invoice_number snum, s.grand_total stot, z.encendida enc
    from emi left join lateral (select x.* from public.conta_despacho_empresa x where x.account_id = emi.account_id and x.party_id = emi.party_id limit 1) d on true
    left join public.supplier_invoice s on s.id = emi.recibida_id left join public.conta_erp10_salida_empresa z on z.company_id = s.company_id),
lados(e) as (values ('q'), ('a'))
select clave, valor from (
  select l.e, m.k, l.e || ' · ' || m.que clave, (select case m.k
      when 1 then count(*) filter (where estado = 'nueva') when 2 then count(*) filter (where estado = 'pdf_puesto') when 3 then count(*) filter (where estado = 'ya_estaba')
      when 4 then count(*) filter (where estado = 'duda') when 5 then count(*) filter (where estado = 'fallo')
      when 6 then count(*) filter (where estado = 'nueva' and doc is not null and sst = 'en_revision' and snum = num and stot = total)
      when 7 then count(*) filter (where estado = 'nueva' and prov is null)
      when 8 then count(*) filter (where estado = 'nueva' and doc is not null and exists (select 1 from storage.objects o where o.bucket_id = 'receipt-uploads' and o.name = doc))
      when 9 then count(*) filter (where estado = 'nueva' and enc)
      when 10 then count(*) filter (where cli is null and codigo is not null)
      when 11 then count(*) filter (where cli is null and codigo is not null and conta is not null)
      when 12 then count(*) filter (where cli is null and codigo is not null and conta is not null and baja is null and falta is null)
      when 13 then count(distinct codigo) filter (where cli is null and codigo is not null and conta is not null and baja is null and falta is null)
      when 14 then count(*) filter (where cli is null and codigo is not null and conta is not null and baja is null and falta is null and conta = 'general')
      when 15 then count(*) filter (where cli is null and codigo is not null and conta is not null and baja is null and falta is null and conta = 'modulos') end from fin where fin.e = l.e)::text valor
    from lados l cross join (values (1, 'nuevas'), (2, 'con el PDF puesto'), (3, 'ya estaban'), (4, 'en duda'), (5, 'fallos'), (6, 'nuevas como en la emitida, por revisar y con PDF'), (7, 'nuevas sin proveedor'),
      (8, 'nuevas con el PDF en el almacén'), (9, 'nuevas de una empresa con la salida a ERP10 encendida'), (10, 'sin empresa y con código'), (11, '· con contabilidad en ERP10'), (12, '· y sin baja'), (13, '· sus clientes'),
      (14, '· en plan general'), (15, '· en módulos')) m(k, que)
) t order by e, k;
