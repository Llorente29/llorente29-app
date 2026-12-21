-- scripts/conta/produccion/cuentas/claude-project-thread-mit2px-fuentes.sql
--
-- FC3 · SOLO LEE. SOLO NÚMEROS (T11). De los clientes de QBO facturados en 2026 a los que aún les falta un dato, cuántos lo tienen,
-- entero o a medias, en algún sitio que la 2130 no miró o descartó.
with e as (select id, account_id from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
  b as materialized (
    select p.id, p.name nombre, public.party_nif(p.tax_id) nif, e.id company_id, e.account_id, k.codigo_cliente codigo, k.gc_cliente_id,
           nullif(btrim(f.fiscal_street), '') is null f_calle, nullif(btrim(f.fiscal_postal_code), '') is null or nullif(btrim(f.fiscal_city), '') is null f_cpc,
           nullif(btrim(f.email), '') is null f_correo, nullif(btrim(f.phone), '') is null f_tel, nullif(btrim(f.entity_kind), '') is null f_tipo,
           nullif(btrim(f.fiscal_street), '') calle, coalesce(f.country_code, 'ES') pais
      from e join public.party p on p.account_id = e.account_id and p.archived_at is null -- quieta: solo se mide, y las fichas no se trabajan mientras se ensaya
      left join public.customer_fiscal f on f.party_id = p.id
      left join public.conta_cobro_cliente k on k.company_id = e.id and k.party_id = p.id
     where exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.id and i.status = 'emitida' and i.issue_date >= date '2026-01-01')
  ),
  m as materialized (select * from b where f_calle or f_cpc or f_correo or f_tel or f_tipo),
  c as (  -- cada sitio, con lo que dice (texto de dirección, correo, teléfono)
    select m.id, 'ERP10 mismo código' s, concat_ws(' ', k.direccion, k.codigo_postal, k.poblacion) dir, k.email correo, k.telefonos tel from m join public.conta_cegid_cliente k on k.company_id = m.company_id and k.codigo = m.codigo
    union all select m.id, 'ERP10 mismo NIF', concat_ws(' ', k.direccion, k.codigo_postal, k.poblacion), k.email, k.telefonos from m join public.conta_cegid_cliente k on k.account_id = m.account_id and public.party_nif(k.nif) = m.nif
    union all select m.id, 'ERP10 mismo nombre', concat_ws(' ', k.direccion, k.codigo_postal, k.poblacion), k.email, k.telefonos from m join public.conta_cegid_cliente k on k.account_id = m.account_id and public._conta_nombre_comparar(k.nombre_fiscal, m.nombre) = 'igual'
    union all select m.id, 'Contabilidades de ERP10', concat_ws(' ', t.direccion, t.codigo_postal, t.poblacion), null, t.telefono from m join public.conta_erp10_tercero_importado t on t.account_id = m.account_id and public.party_nif(t.nif) = m.nif
    union all select m.id, 'Bitrix24 su ficha', concat_ws(' ', g.ficha ->> 'calle', g.ficha ->> 'cp', g.ficha ->> 'poblacion'), g.ficha ->> 'correos', g.ficha ->> 'telefonos' from m join public.conta_gestoria_cliente g on g.party_id = m.id
    union all select m.id, 'Bitrix24 otras direcciones', g.ficha ->> 'otrasDirecciones', null, null from m join public.conta_gestoria_cliente g on g.party_id = m.id where jsonb_typeof(g.ficha -> 'otrasDirecciones') = 'array' and jsonb_array_length(g.ficha -> 'otrasDirecciones') > 0
    union all select m.id, 'Bitrix24 fichas unidas', concat_ws(' ', g.ficha ->> 'calle', g.ficha ->> 'cp', g.ficha ->> 'poblacion'), g.ficha ->> 'correos', g.ficha ->> 'telefonos' from m join public.conta_gestoria_ficha g on g.account_id = m.account_id and (g.party_id = m.id or public.party_nif(g.ficha ->> 'nif') = m.nif)
    union all select m.id, 'Bitrix24 contactos y empresas', null, f.correo, f.telefono from m join public.conta_crm_fuente f on f.account_id = m.account_id and (f.party_id = m.id or public.party_nif(f.nif) = m.nif) and f.borrado_externo_at is null
    union all select m.id, 'Bitrix24 copia entera', (select string_agg(v.value, ' · ') from jsonb_each_text(r.datos) v where v.value ~ '(^|\D)(0[1-9]|[1-4]\d|5[0-2])\d{3}(\D|$)' and v.value ~* '\m(calle|c/|avda?|avenida|plaza|pza|paseo|camino|carrer|ctra|carretera|ronda|travesia|urb)'), null, null
      from m join public.conta_crm_fuente f on f.account_id = m.account_id and (f.party_id = m.id or public.party_nif(f.nif) = m.nif) and f.borrado_externo_at is null
      join public.conta_crm_bitrix_crudo r on r.account_id = f.account_id and r.tipo = f.tipo and r.bitrix_id = f.externo_id
    union all select m.id, 'Su empresa en Sumied', concat_ws(' ', c.fiscal_street, c.fiscal_number, c.fiscal_postal_code, c.fiscal_city), c.email, c.phone from m join public.company c on c.account_id = m.account_id and public.party_nif(c.tax_id) = m.nif
    union all select m.id, 'Factura de la otra sociedad', concat_ws(' ', i.customer ->> 'calle', i.customer ->> 'cp', i.customer ->> 'ciudad'), i.email_to, null from m join public.customer_invoice i on i.account_id = m.account_id and i.party_id = m.id and i.status = 'emitida'
    union all select m.id, 'Proveedor con su NIF', concat_ws(' ', x.address, x.fiscal_street, x.fiscal_postal_code, x.fiscal_city), x.email, x.phone from m join public.supplier x on x.account_id = m.account_id and public.party_nif(x.tax_id) = m.nif
    union all select m.id, 'GoCardless (sin dirección aún)', null, g.correo, null from m join public.conta_gc_cliente g on g.account_id = m.account_id and (g.party_id = m.id or g.gc_id = m.gc_cliente_id or public.party_nif(g.nif) = m.nif)
  ),
  u as (  -- por cliente y sitio: ¿trae lo que le falta?
    select c.s, m.id,
           bool_or((m.f_calle or m.f_cpc) and nullif(btrim(c.dir), '') is not null) algo,
           bool_or((m.f_calle or m.f_cpc) and c.dir ~ '(^|\D)\d{5}(\D|$)' and c.dir ~ '[[:alpha:]]{3}') con_cp,
           bool_or(m.f_correo and c.correo ~ '@') correo, bool_or(m.f_tel and length(regexp_replace(coalesce(c.tel, ''), '\D', '', 'g')) >= 9) tel
      from c join m on m.id = c.id group by 1, 2
  )
select clave, valor from (
  select 1 o, 'QBO 2026 · incompletos' clave, count(*)::text valor from m
  union all select 2, 'Falta la calle', count(*) filter (where f_calle)::text from m
  union all select 3, 'Tiene calle, falta CP o ciudad', count(*) filter (where not f_calle and f_cpc)::text from m
  union all select 4, 'De ellos, de fuera de España', count(*) filter (where pais <> 'ES')::text from m
  union all select 5, 'Tienen ficha de GoCardless', count(*) filter (where exists (select 1 from public.conta_gc_cliente g where g.account_id = m.account_id and (g.party_id = m.id or g.gc_id = m.gc_cliente_id or public.party_nif(g.nif) = m.nif)))::text from m
  union all select 6, 'Sin dirección y con GoCardless', count(*) filter (where (f_calle or f_cpc) and exists (select 1 from public.conta_gc_cliente g where g.account_id = m.account_id and (g.party_id = m.id or g.gc_id = m.gc_cliente_id or public.party_nif(g.nif) = m.nif)))::text from m
  union all select 7, 'Sin teléfono y con GoCardless', count(*) filter (where f_tel and exists (select 1 from public.conta_gc_cliente g where g.account_id = m.account_id and (g.party_id = m.id or g.gc_id = m.gc_cliente_id or public.party_nif(g.nif) = m.nif)))::text from m
  union all select 8, 'Sin dirección y con algo en algún sitio', count(distinct u.id)::text from u where algo
  union all select 9, 'Sin dirección y con código postal en algún sitio', count(distinct u.id)::text from u where con_cp
  union all select 10, 'Sin correo y con uno en algún sitio', count(distinct u.id)::text from u where correo
  union all select 11, 'Sin teléfono y con uno en algún sitio', count(distinct u.id)::text from u where tel
  union all select 12, 'Sin tipo y con NIF válido', count(*) filter (where f_tipo and public._conta_nif_clase(nif) <> '')::text from m
  union all select 20 + s.n * 4 + q.k, s.s || ' · ' || q.que, count(*) filter (where case q.k when 0 then u.algo when 1 then u.con_cp when 2 then u.correo else u.tel end)::text
    from (values (1, 'ERP10 mismo código'), (2, 'ERP10 mismo NIF'), (3, 'ERP10 mismo nombre'), (4, 'Contabilidades de ERP10'), (5, 'Bitrix24 su ficha'), (6, 'Bitrix24 otras direcciones'), (7, 'Bitrix24 fichas unidas'), (8, 'Bitrix24 contactos y empresas'), (9, 'Bitrix24 copia entera'), (10, 'Su empresa en Sumied'), (11, 'Factura de la otra sociedad'), (12, 'Proveedor con su NIF'), (13, 'GoCardless (sin dirección aún)')) s(n, s) cross join (values (0, 'dirección, algo'), (1, 'dirección con código postal'), (2, 'correo'), (3, 'teléfono')) q(k, que) left join u on u.s = s.s group by s.n, s.s, q.k, q.que
) x order by o, clave;
