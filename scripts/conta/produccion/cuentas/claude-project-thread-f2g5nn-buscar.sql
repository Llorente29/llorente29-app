-- scripts/conta/produccion/cuentas/claude-project-thread-f2g5nn-buscar.sql
--
-- EMC2 · SOLO LEE. Los clientes facturados (QBO y la autónoma, 4T de 2026) que no están unidos a ningún código de ERP10: ¿están con otro nombre u otro N.I.F.?
-- Se buscan con lo suyo y con lo que de ellos dicen Bitrix24 (conta_crm_fuente), GoCardless (conta_gc_cliente) y las relaciones del CRM. Sin nombres ni
-- N.I.F. en la salida (T11): el id de la ficha en Sumied, el código de ERP10 y por qué camino.
-- Caminos: 1 mismo N.I.F. · 2 el N.I.F. que tiene en Bitrix24 o GoCardless · 3 mismo nombre · 4 el nombre que tiene en Bitrix24 o GoCardless · 5 un nombre
-- dentro del otro · 6 nombre parecido · 7 relación apuntada en el CRM o en Bitrix24 · 8 mismo correo o teléfono (en menos de cuatro fichas) · 9 dos palabras
-- iguales, una de ellas rara (hay que mirarlo) · 0 ninguno.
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
camp as materialized (  -- los campos de Bitrix24 cuya etiqueta habla de ERP10, de Diez o de un código
  select b.tipo t0, b.bitrix_id tipo, k.key campo from public.conta_crm_bitrix_crudo b join des on b.account_id = des.a and b.tipo = 'campos' cross join lateral jsonb_each(b.datos) k where k.value->>'etiqueta' ~* 'erp|diez|c[oó]digo.*(cliente|empresa|programa|conta)|n[uú]mero.*(cliente|empresa)|n[ºo°].*cliente'),
bcod as materialized (
  select f.party_id p, c.campo, r.datos->>c.campo v from fue f join camp c on c.tipo = f.tipo join public.conta_crm_bitrix_crudo r on r.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and r.tipo = f.tipo and r.bitrix_id = f.externo_id where nullif(btrim(r.datos->>c.campo), '') is not null),
-- Los clientes de GoCardless suyos: el enlazado, el que tiene su correo y el que tiene su N.I.F.
gcs as materialized (
  select c.p, g.company_id, g.gc_id, g.nombre, public._conta_nif_clave(g.nif) nif from cli c join public.conta_gc_cliente g on g.party_id = c.p
  union select c.p, g.company_id, g.gc_id, g.nombre, public._conta_nif_clave(g.nif) from cli c join public.customer_fiscal f on f.party_id = c.p join public.conta_gc_cliente g on lower(btrim(g.correo)) = lower(btrim(f.email)) and g.account_id = f.account_id and g.party_id is null),
sabe as materialized (
  select p, 0 fu, nombre, nif from emi union select c.p, 0, y.name, public._conta_nif_clave(y.tax_id) from cli c join public.party y on y.id = c.p
  union select c.p, 0, v.n, null from cli c join public.customer_fiscal f on f.party_id = c.p cross join lateral (values (f.legal_name), (f.trade_name)) v(n)
  union select c.p, 1, f.nombre, f.nif from cli c join fue f on f.party_id = c.p
  union select p, 2, nombre, nif from gcs
  union select g.p, 2, btrim(regexp_replace(s.nombre, '(gestor[ií]a|gestoria|mensual|cuota|contabilidad|laboral|aut[oó]nomos?|servicios?)', ' ', 'gi')), null from gcs g join public.conta_gc_suscripcion s on s.company_id = g.company_id and s.gc_cliente_id = g.gc_id
  union select e.p, 1, v.n, null from emi e join public.conta_cegid_cliente k on k.company_id = e.emisor and length(e.nif) >= 8 and public._conta_nif_clave(k.nif) = e.nif cross join lateral (values (k.nombre_fiscal), (k.nombre_comercial)) v(n)
  -- Fuente 3, las personas de alrededor: lo que va entre paréntesis en su nombre, y los contactos o empresas que Bitrix24 le cuelga.
  union select p, 3, (regexp_match(nombre, '\(([^)]{5,})'))[1], null from emi where nombre ~ '\([^)]{5,}'
  union select c.p, 3, (regexp_match(y.name, '\(([^)]{5,})'))[1], null from cli c join public.party y on y.id = c.p where y.name ~ '\([^)]{5,}'
  union select c.p, 3, r.con_nombre, null from cli c join public.conta_crm_relacion r on r.party_id = c.p where r.con_nombre is not null and r.borrado_at is null and r.estado <> 'descartada'
  union select c.p, 3, b.nombre, b.nif from cli c join fue a on a.party_id = c.p join fue b on (b.tipo = 'company' and b.externo_id = a.empresa_externo) or (b.tipo = 'contact' and b.externo_id = a.contacto_externo)
  union select c.p, 3, b.nombre, b.nif from cli c join fue a on a.party_id = c.p join fue b on (a.tipo = 'company' and a.externo_id = b.empresa_externo) or (a.tipo = 'contact' and a.externo_id = b.contacto_externo)),
pal_c as materialized (select row_number() over () k, s.p, s.fu, s.nombre, public._conta_nombre_palabras(s.nombre) w from (select distinct p, fu, nombre from sabe where nombre is not null) s),
pal_e as materialized (select row_number() over () k, e.id, v.n nombre, public._conta_nombre_palabras(v.n) w from erp e cross join lateral (values (e.erp10->>'nombre'), (e.erp10->>'comercial')) v(n) where v.n is not null),
we as materialized (select k, x from pal_e, unnest(w) x where length(x) >= 3 group by 1, 2),
raras as materialized (select x from we group by x having count(*) <= 4),
wc as materialized (select k, x from pal_c, unnest(w) x where length(x) >= 3 group by 1, 2),
-- Se comparan solo los que comparten dos palabras, o una rara de cinco letras o más.
par as materialized (select wc.k kc, we.k ke, count(*) comunes, bool_or(r.x is not null and length(we.x) >= 5) rara from wc join we using (x) left join raras r using (x) group by 1, 2 having count(*) >= 2 or bool_or(r.x is not null and length(we.x) >= 5)),
nom as materialized (select c.p, c.fu, e.id, public._conta_nombre_comparar(c.nombre, e.nombre) r, par.comunes, par.rara, cardinality(c.w) nc, cardinality(e.w) ne from par join pal_c c on c.k = par.kc join pal_e e on e.k = par.ke),
-- Correos y teléfonos de todas las fichas, de donde estén.
via as materialized (
  select party_id p, correo v from fue where correo is not null and party_id is not null union select party_id, tel from fue where tel is not null and party_id is not null
  union select f.party_id, lower(btrim(f.email)) from public.customer_fiscal f, des where f.account_id = des.a and f.email is not null
  union select f.party_id, public._conta_telefono(f.phone) from public.customer_fiscal f, des where f.account_id = des.a and f.phone is not null
  union select g.party_id, lower(btrim(g.correo)) from public.conta_gc_cliente g, des where g.account_id = des.a and g.correo is not null and g.party_id is not null),
pocas as materialized (select v from via where v is not null group by v having count(distinct p) between 2 and 3),
caminos as (
  select s.p, e.id, case s.fu when 0 then 1 when 3 then 7 else 2 end via from sabe s join erp e on e.nif = s.nif where length(s.nif) >= 8
  union all select p, id, case when fu = 3 then case when r = 'igual' or (r in ('contiene_a', 'contiene_b') and comunes >= 2) then 7 end when r = 'igual' and fu = 0 then 3 when r = 'igual' then 4 when r in ('contiene_a', 'contiene_b') and comunes >= 2 then 5 when r = 'parecido' then 6 when comunes >= 2 and rara then 9 end from nom
  union all select r.party_id, e.id, 7 from public.conta_crm_relacion r join erp e on e.party_id = r.con_party where r.borrado_at is null and r.estado <> 'descartada'
  union all select r.con_party, e.id, 7 from public.conta_crm_relacion r join erp e on e.party_id = r.party_id where r.borrado_at is null and r.estado <> 'descartada'
  union all select a.party_id, e.id, 7 from fue a join fue b on (b.tipo = 'company' and b.externo_id = a.empresa_externo) or (b.tipo = 'contact' and b.externo_id = a.contacto_externo) join erp e on e.party_id = b.party_id
  union all select b.party_id, e.id, 7 from fue a join fue b on (b.tipo = 'company' and b.externo_id = a.empresa_externo) or (b.tipo = 'contact' and b.externo_id = a.contacto_externo) join erp e on e.party_id = a.party_id
  union all select x.p, e.id, 8 from via x join pocas on pocas.v = x.v join via y on y.v = x.v and y.p <> x.p join erp e on e.party_id = y.p),
mejor as materialized (select k.p, k.id, min(k.via) via from caminos k join cli on cli.p = k.p where k.via is not null group by 1, 2),
sale as materialized (
  select c.p, c.q, c.n, c.servicio, m.via, e.codigo, e.company_id, e.party_id ep, e.erp10, row_number() over (partition by c.p order by m.via nulls last, e.company_id is null, (e.erp10->>'baja') is not null, e.codigo) orden,
         dense_rank() over (order by c.q desc, c.p) cn
    from cli c left join mejor m on m.p = c.p left join erp e on e.id = m.id)
select clave, valor from (
  select 0 a, 0 b, 0 c, 'clientes por buscar' clave, count(*)::text valor from cli
  union all select 0, 1, 0, 'con ficha en Bitrix24', count(*)::text from cli where exists (select 1 from fue where fue.party_id = cli.p)
  union all select 0, 2, 0, 'con cliente en GoCardless', count(*)::text from cli where exists (select 1 from public.conta_gc_cliente g where g.party_id = cli.p)
  union all select 0, 3 + v, 0, 'su mejor camino es el ' || v, (select count(*) from sale where orden = 1 and coalesce(via, 0) = v)::text from generate_series(0, 9) v
  union all select 0, 20 + m, 0, 'sin ninguno · ' || case m when 1 then 'activos' when 2 then 'con suscripción viva en GoCardless' when 3 then 'sociedades' when 4 then 'con facturas antes de 2026' when 5 then 'su primera factura es del 4T' else 'con servicio de gestoría, contabilidad o laboral' end,
      (select count(*) from sale s left join public.conta_crm_cliente_estado t on t.party_id = s.p where s.orden = 1 and s.via is null and case m when 1 then t.estado = 'activo'
         when 2 then exists (select 1 from gcs g join public.conta_gc_suscripcion x on x.company_id = g.company_id and x.gc_cliente_id = g.gc_id and x.estado = 'active' where g.p = s.p) when 3 then exists (select 1 from emi where emi.p = s.p and emi.nif ~ '^[A-HJ-NP-SUVW]')
         when 4 then exists (select 1 from public.customer_invoice i where i.party_id = s.p and i.status = 'emitida' and i.issue_date < '2026-01-01') when 5 then not exists (select 1 from public.customer_invoice i where i.party_id = s.p and i.status = 'emitida' and i.issue_date < '2026-10-01') else s.servicio end)::text from generate_series(1, 6) m
  union all select 0, 30, 0, 'campos de Bitrix24 con un código', count(*)::text from camp
  union all select 0, 31, 0, 'de los que se buscan, con ese código relleno', count(distinct cli.p)::text from bcod join cli using (p)
  union all select 0, 32, 0, 'y es un código de ERP10', count(distinct cli.p)::text from bcod join cli using (p) join erp on ltrim(erp.codigo, '0') = ltrim(btrim(bcod.v), '0')
  union all select 0, 33, 0, 'en los clientes que sí están, ese código es el suyo', count(distinct bcod.p)::text from bcod join erp on erp.party_id = bcod.p and ltrim(erp.codigo, '0') = ltrim(btrim(bcod.v), '0')
  union all select 0, 40, 0, 'códigos de ERP10 · el más alto', max(codigo::int)::text from erp where codigo ~ '^\d{1,5}$'
  union all select 0, 41, 0, 'códigos de ERP10 · huecos desde el 900', (select count(*) from generate_series(900, (select max(codigo::int) from erp where codigo ~ '^\d{1,5}$')) g where not exists (select 1 from erp where ltrim(codigo, '0') = g::text))::text
  -- Cuándo se dio de alta lo que hay en ERP10: por mes desde 2025 (año y mes), y la primera factura de los que no salen.
  union all select 0, 50 + row_number() over (order by g)::int, 0, 'altas en ERP10 · ' || to_char(g, 'YYYY-MM'), (select count(*) from erp where left(erp10->>'alta', 7) = to_char(g, 'YYYY-MM'))::text from generate_series('2025-07-01'::date, '2026-12-01', '1 month') g
  union all select 0, 80 + row_number() over (order by g)::int, 0, 'sin ninguno · primera factura en ' || to_char(g, 'YYYY-MM'),
      (select count(*) from sale s where s.orden = 1 and s.via is null and (select to_char(min(i.issue_date), 'YYYY-MM') from public.customer_invoice i where i.party_id = s.p and i.status = 'emitida') = to_char(g, 'YYYY-MM'))::text from generate_series('2026-01-01'::date, '2026-12-01', '1 month') g
  -- Los 25 huecos más largos de los códigos de ERP10: el primero que falta y, en las tres últimas cifras, cuántos seguidos.
  union all select 0, 100 + n::int, 0, 'hueco ' || n, coalesce((select (desde::bigint * 1000 + largo)::text from (select row_number() over (order by largo desc, desde) r, desde, largo from (
      select min(g) desde, count(*) largo from (select g, g - row_number() over (order by g) i from generate_series(1, (select max(codigo::int) from erp where codigo ~ '^\d{1,5}$')) g where not exists (select 1 from erp where ltrim(codigo, '0') = g::text)) h group by i) j) z where z.r = n), '0')
    from generate_series(1, 25) n
  union all select 0, 130, 0, 'altas en ERP10 · sin fecha', count(*)::text from erp where erp10->>'alta' is null
  union all select 0, 131, 0, 'el código más alto con alta antes de 2026', max(codigo::int)::text from erp where codigo ~ '^\d{1,5}$' and erp10->>'alta' < '2026-01-01'
  -- Por cliente: su id; y hasta tres códigos: camino, código de cinco cifras, con empresa en Sumied, de baja, con contabilidad, con laboral, emisor (1 QBO), servicio y facturas.
  union all select 1, cn::int, 0, 'cliente ' || cn, replace(p::text, '-', '') from sale where orden = 1
  union all select 1, cn::int, orden::int, 'cliente ' || cn || ' · ' || orden, concat(coalesce(via, 0), lpad(coalesce(substring(codigo from '^\d{1,5}$'), '0'), 5, '0'), (company_id is not null)::int, ((erp10->>'baja') is not null)::int,
         ((erp10->>'contabilidad') is not null)::int, coalesce((erp10->>'laboral')::boolean, false)::int, q::int, coalesce(servicio, false)::int, lpad(least(n, 99)::text, 2, '0')) from sale where orden <= 3 and via is not null
  -- La ficha de Sumied de cada código encontrado (o 0 si no tiene).
  union all select 1, cn::int, 10 + orden::int, 'cliente ' || cn || ' · ' || orden || ' · su ficha', coalesce(replace(ep::text, '-', ''), '0') from sale where orden <= 3 and via is not null
) t order by a, b, c;
