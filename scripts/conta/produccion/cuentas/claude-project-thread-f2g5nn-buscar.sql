-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn-buscar.sql
--
-- EMC2 · SOLO LEE. Los clientes facturados (QBO y la autónoma, 4T de 2026) que no están unidos a ningún código de ERP10: ¿están con otro nombre u otro N.I.F.?
-- Se buscan con lo suyo y con lo que de ellos dicen Bitrix24 (conta_crm_fuente), GoCardless (conta_gc_cliente) y las relaciones del CRM. Sin nombres ni
-- N.I.F. en la salida (T11): el id de la ficha en Sumied, el código de ERP10 y por qué camino.
-- Caminos: 1 mismo N.I.F. · 2 el N.I.F. que tiene en Bitrix24 o GoCardless · 3 mismo nombre · 4 el nombre que tiene en Bitrix24 o GoCardless · 5 un nombre
-- dentro del otro · 6 nombre parecido · 7 relación apuntada en el CRM o en Bitrix24 · 8 mismo correo o teléfono (en menos de cuatro fichas).
with
des as (select 'f4e8032d-510a-4e57-914c-4b67732d8655'::uuid a),
emi as materialized (
  select i.party_id p, i.company_id emisor, i.number, public._conta_nif_clave(i.customer->>'nif') nif, i.customer->>'nombre' nombre, i.id
    from public.customer_invoice i, des where i.account_id = des.a and i.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644')
     and i.status = 'emitida' and i.pdf_path is not null and i.issue_date between '2026-10-01' and '2026-12-31' and i.party_id is not null
     and not exists (select 1 from public.conta_despacho_empresa d where d.account_id = des.a and d.party_id = i.party_id and (d.company_id is not null or d.codigo is not null))),
cli as materialized (
  select e.p, bool_or(e.emisor = '58e574ec-012a-4483-9f5b-3501cc023ba4') q, count(distinct e.id) n,
         bool_or(lower(l.concept) ~ 'gestor[ií]a|contab|aut[oó]nom|fiscal|impuesto|laboral|n[oó]mina|seguridad social') servicio
    from emi e left join public.customer_invoice_line l on l.invoice_id = e.id group by 1),
erp as materialized (select d.id, d.codigo, d.party_id, d.company_id, d.erp10, public._conta_nif_clave(d.erp10->>'nif') nif from public.conta_despacho_empresa d, des where d.account_id = des.a and d.codigo is not null),
-- Lo que se sabe de cada cliente: fuente 0 lo suyo, 1 Bitrix24, 2 GoCardless.
fue as materialized (select f.party_id, f.tipo, f.externo_id, f.nombre, public._conta_nif_clave(f.nif) nif, lower(f.correo) correo, public._conta_telefono(f.telefono) tel, f.empresa_externo, f.contacto_externo
    from public.conta_crm_fuente f, des where f.account_id = des.a and f.tipo in ('company', 'contact')),
sabe as materialized (
  select p, 0 fu, nombre, nif from emi union select c.p, 0, y.name, public._conta_nif_clave(y.tax_id) from cli c join public.party y on y.id = c.p
  union select c.p, 0, v.n, null from cli c join public.customer_fiscal f on f.party_id = c.p cross join lateral (values (f.legal_name), (f.trade_name)) v(n)
  union select c.p, 1, f.nombre, f.nif from cli c join fue f on f.party_id = c.p
  union select c.p, 2, g.nombre, public._conta_nif_clave(g.nif) from cli c join public.conta_gc_cliente g on g.party_id = c.p),
pal_c as materialized (select row_number() over () k, s.p, s.fu, s.nombre, public._conta_nombre_palabras(s.nombre) w from (select distinct p, fu, nombre from sabe where nombre is not null) s),
pal_e as materialized (select row_number() over () k, e.id, v.n nombre, public._conta_nombre_palabras(v.n) w from erp e cross join lateral (values (e.erp10->>'nombre'), (e.erp10->>'comercial')) v(n) where v.n is not null),
we as materialized (select k, x from pal_e, unnest(w) x where length(x) >= 3 group by 1, 2),
raras as materialized (select x from we group by x having count(*) <= 4),
wc as materialized (select k, x from pal_c, unnest(w) x where length(x) >= 3 group by 1, 2),
-- Se comparan solo los que comparten dos palabras, o una rara de cinco letras o más.
par as materialized (select wc.k kc, we.k ke, count(*) comunes, bool_or(r.x is not null and length(we.x) >= 5) rara from wc join we using (x) left join raras r using (x) group by 1, 2 having count(*) >= 2 or bool_or(r.x is not null and length(we.x) >= 5)),
nom as materialized (select c.p, c.fu, e.id, public._conta_nombre_comparar(c.nombre, e.nombre) r, par.comunes, cardinality(c.w) nc, cardinality(e.w) ne from par join pal_c c on c.k = par.kc join pal_e e on e.k = par.ke),
-- Correos y teléfonos de todas las fichas, de donde estén.
via as materialized (
  select party_id p, correo v from fue where correo is not null and party_id is not null union select party_id, tel from fue where tel is not null and party_id is not null
  union select f.party_id, lower(btrim(f.email)) from public.customer_fiscal f, des where f.account_id = des.a and f.email is not null
  union select f.party_id, public._conta_telefono(f.phone) from public.customer_fiscal f, des where f.account_id = des.a and f.phone is not null
  union select g.party_id, lower(btrim(g.correo)) from public.conta_gc_cliente g, des where g.account_id = des.a and g.correo is not null and g.party_id is not null),
pocas as materialized (select v from via where v is not null group by v having count(distinct p) between 2 and 3),
caminos as (
  select s.p, e.id, case when s.fu = 0 then 1 else 2 end via from sabe s join erp e on e.nif = s.nif where length(s.nif) >= 8
  union all select p, id, case when r = 'igual' and fu = 0 then 3 when r = 'igual' then 4 when r in ('contiene_a', 'contiene_b') and comunes >= 2 then 5 when r = 'parecido' then 6 end from nom
  union all select r.party_id, e.id, 7 from public.conta_crm_relacion r join erp e on e.party_id = r.con_party where r.borrado_at is null and r.estado <> 'descartada'
  union all select r.con_party, e.id, 7 from public.conta_crm_relacion r join erp e on e.party_id = r.party_id where r.borrado_at is null and r.estado <> 'descartada'
  union all select a.party_id, e.id, 7 from fue a join fue b on (b.tipo = 'company' and b.externo_id = a.empresa_externo) or (b.tipo = 'contact' and b.externo_id = a.contacto_externo) join erp e on e.party_id = b.party_id
  union all select b.party_id, e.id, 7 from fue a join fue b on (b.tipo = 'company' and b.externo_id = a.empresa_externo) or (b.tipo = 'contact' and b.externo_id = a.contacto_externo) join erp e on e.party_id = a.party_id
  union all select x.p, e.id, 8 from via x join pocas on pocas.v = x.v join via y on y.v = x.v and y.p <> x.p join erp e on e.party_id = y.p),
mejor as materialized (select k.p, k.id, min(k.via) via from caminos k join cli on cli.p = k.p where k.via is not null group by 1, 2),
sale as materialized (
  select c.p, c.q, c.n, c.servicio, m.via, e.codigo, e.company_id, e.erp10, row_number() over (partition by c.p order by m.via nulls last, e.company_id is null, (e.erp10->>'baja') is not null, e.codigo) orden,
         dense_rank() over (order by c.q desc, c.p) cn
    from cli c left join mejor m on m.p = c.p left join erp e on e.id = m.id)
select clave, valor from (
  select 0 a, 0 b, 0 c, 'clientes por buscar' clave, count(*)::text valor from cli
  union all select 0, 1, 0, 'con ficha en Bitrix24', count(*)::text from cli where exists (select 1 from fue where fue.party_id = cli.p)
  union all select 0, 2, 0, 'con cliente en GoCardless', count(*)::text from cli where exists (select 1 from public.conta_gc_cliente g where g.party_id = cli.p)
  union all select 0, 3 + v, 0, 'su mejor camino es el ' || v, (select count(*) from sale where orden = 1 and coalesce(via, 9) = v)::text from generate_series(1, 9) v
  -- Por cliente: su id; y hasta tres códigos: camino, código de cinco cifras, con empresa en Sumied, de baja, con contabilidad, con laboral, emisor (1 QBO), servicio y facturas.
  union all select 1, cn::int, 0, 'cliente ' || cn, replace(p::text, '-', '') from sale where orden = 1
  union all select 1, cn::int, orden::int, 'cliente ' || cn || ' · ' || orden, concat(coalesce(via, 9), lpad(coalesce(substring(codigo from '^\d{1,5}$'), '0'), 5, '0'), (company_id is not null)::int, ((erp10->>'baja') is not null)::int,
         ((erp10->>'contabilidad') is not null)::int, coalesce((erp10->>'laboral')::boolean, false)::int, q::int, coalesce(servicio, false)::int, lpad(least(n, 99)::text, 2, '0')) from sale where orden <= 3
) t order by a, b, c;
