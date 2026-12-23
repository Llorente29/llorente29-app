-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn.sql
--
-- EMC2 · Lo que ha pasado Sumied (EMC1) y lo que queda para ERP10, de QBO (q) y de la autónoma (a). SOLO LEE. Solo recuentos (T11), siempre las mismas filas.
with emi as materialized (
  select case i.company_id when '58e574ec-012a-4483-9f5b-3501cc023ba4' then 'q' else 'a' end e, i.id, i.account_id, i.company_id, i.party_id, i.number_text num, i.total, public._conta_nif_clave(i.customer->>'nif') nif, h.estado, h.recibida_id
    from public.customer_invoice i left join public.conta_emitida_a_cliente h on h.emitida_id = i.id
   where i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and i.status = 'emitida' and i.pdf_path is not null and i.issue_date between '2026-10-01' and '2026-12-31'),
fin as materialized (
  select emi.*, d.codigo, d.company_id cli, d.erp10, d.erp10->>'baja' baja, d.erp10->>'contabilidad' conta, d.erp10_falta_desde falta,
         s.status sst, s.raw_document_url doc, s.supplier_id prov, s.invoice_number snum, s.grand_total stot, z.encendida enc
    from emi left join lateral (select x.* from public.conta_despacho_empresa x where x.account_id = emi.account_id and x.party_id = emi.party_id limit 1) d on true
    left join public.supplier_invoice s on s.id = emi.recibida_id left join public.conta_erp10_salida_empresa z on z.company_id = s.company_id),
lados(e) as (values ('q'), ('a')),
-- Sin empresa en Sumied y sin código: quiénes son. «otra»: su N.I.F. sale en otra fila del despacho con código o con empresa (sin unir).
nadie as materialized (
  select f.*, t.txt, coalesce(o.codigo is not null, false) otra_codigo, coalesce(o.company_id is not null, false) otra_empresa
    from fin f
    left join lateral (select string_agg(lower(l.concept), ' ') txt from public.customer_invoice_line l where l.invoice_id = f.id) t on true
    left join lateral (select x.codigo, x.company_id from public.conta_despacho_empresa x left join public.company c on c.id = x.company_id
                        where x.account_id = f.account_id and x.party_id is distinct from f.party_id and length(f.nif) >= 8 and f.nif in (public._conta_nif_clave(x.erp10->>'nif'), public._conta_nif_clave(c.tax_id))
                        order by x.company_id is null, x.codigo is null limit 1) o on true
   where f.cli is null and f.codigo is null),
-- La lista de ERP10 por nombre, con las palabras en orden alfabético (ERP10 y la factura no ponen los apellidos igual).
porn as materialized (
  select x.account_id, (select string_agg(w, ' ' order by w) from regexp_split_to_table(regexp_replace(lower(translate(lower(n.v), 'áéíóúüàèìòùñç', 'aeiouuaeiounc')), '[^a-z0-9]+', ' ', 'g'), ' ') w where length(w) > 2) clave, x.company_id, x.erp10
    from public.conta_despacho_empresa x cross join lateral (values (x.erp10->>'nombre'), (x.erp10->>'comercial')) n(v) where x.codigo is not null and n.v is not null),
nom as materialized (
  select n.*, exists (select 1 from porn p where p.account_id = n.account_id and p.clave = n.clave) en_lista, exists (select 1 from porn p where p.account_id = n.account_id and p.clave = n.clave and p.company_id is not null) con_empresa,
         exists (select 1 from public.customer_invoice v where v.account_id = n.account_id and v.party_id = n.party_id and v.issue_date < '2026-10-01' and v.status = 'emitida') antes
    from (select f.*, (select string_agg(w, ' ' order by w) from regexp_split_to_table(regexp_replace(lower(translate(lower(i.customer->>'nombre'), 'áéíóúüàèìòùñç', 'aeiouuaeiounc')), '[^a-z0-9]+', ' ', 'g'), ' ') w where length(w) > 2) clave
            from nadie f join public.customer_invoice i on i.id = f.id) n),
cods as (select row_number() over (order by count(*) desc, codigo) n, codigo from fin where cli is null and codigo ~ '^[0-9]+$' and conta is not null and baja is null and falta is null group by codigo)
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
  union all
  select l.e, 100 + m.k, l.e || ' · en ninguno · ' || m.que, (select case m.k when 1 then count(*) when 2 then count(distinct coalesce(nif, id::text)) when 3 then count(*) filter (where otra_codigo) when 4 then count(*) filter (where otra_empresa)
      when 5 then count(*) filter (where nif ~ '^[A-HJ-NP-SUVW]') when 6 then count(*) filter (where txt ~ 'laboral|n[oó]mina|seguridad social') when 7 then count(*) filter (where txt ~ 'renta|irpf')
      when 8 then count(*) filter (where txt ~ 'gestor[ií]a|contab|aut[oó]nom|fiscal|impuesto') when 9 then count(*) filter (where txt !~ 'laboral|n[oó]mina|seguridad social|renta|irpf|gestor[ií]a|contab|aut[oó]nom|fiscal|impuesto')
      when 10 then count(distinct nif) filter (where txt ~ 'gestor[ií]a|contab|aut[oó]nom|fiscal|impuesto|laboral|n[oó]mina|seguridad social') end from nadie where nadie.e = l.e)::text
    from lados l cross join (values (1, 'facturas'), (2, 'clientes'), (3, 'su N.I.F. sí tiene código'), (4, 'su N.I.F. sí tiene empresa'), (5, 'sociedades'), (6, 'laboral'), (7, 'renta'), (8, 'gestoría o contabilidad'), (9, 'otra cosa'), (10, 'clientes con gestoría, contabilidad o laboral')) m(k, que)
  union all
  select l.e, 200 + m.k, l.e || ' · en ninguno · ' || m.que, (select case m.k when 1 then count(distinct nif) filter (where en_lista) when 2 then count(distinct nif) filter (where con_empresa) when 3 then count(distinct nif) filter (where antes)
      when 4 then count(*) filter (where nif is null or length(nif) < 9) when 5 then count(distinct nif) filter (where clave is null) end from nom where nom.e = l.e)::text
    from lados l cross join (values (1, 'su nombre está en ERP10'), (2, 'su nombre está, con empresa en Sumied'), (3, 'ya se le facturaba antes de octubre'), (4, 'facturas sin N.I.F. bueno'), (5, 'sin nombre')) m(k, que)
  union all
  select 'y', m.k, 'lista · ' || m.que, (select case m.k when 1 then count(*) filter (where codigo is not null) when 2 then count(*) filter (where codigo is not null and erp10->>'nif' is null) when 3 then count(*) filter (where codigo is not null and party_id is null)
      when 4 then coalesce(round(extract(epoch from now() - max(erp10_leida_en)) / 3600), -1) when 5 then count(*) filter (where codigo is not null and company_id is null and erp10->>'baja' is null and erp10_falta_desde is null)
      when 6 then count(*) filter (where codigo is not null and erp10->>'laboral' = 'true' and erp10->>'contabilidad' is null and company_id is null and erp10->>'baja' is null) end from public.conta_despacho_empresa where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655')::text
    from (values (1, 'códigos'), (2, 'sin N.I.F.'), (3, 'sin cliente unido'), (4, 'horas desde la última lectura'), (5, 'sin empresa en Sumied y sin baja'), (6, 'solo laboral, sin empresa y sin baja')) m(k, que)
  union all
  -- Los códigos de ERP10 con facturas esperando, los que más tienen primero (al final: cuántos hay cambia cuántas filas salen).
  select 'z', n::int, 'código ' || n, codigo from cods
) t order by e, k;
