-- scripts/conta/produccion/cuentas/claude-project-thread-mit2px-fuentes.sql
--
-- FC3 · SOLO LEE. SOLO NÚMEROS (T11). De los clientes de QBO facturados en 2026 a los que aún les falta un dato, por qué la 2130 no
-- cogió lo que ERP10 tiene de ellos, y si es de fiar.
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
  x as materialized (
    select m.*, (m.f_calle or m.f_cpc) d, public._conta_nif_clase(m.nif) clase, k.codigo is not null pn, k.kdir, k.kcp, k.kpob, fz.cpf, fz.ciuf,
           exists (select 1 from public.conta_provincia_cp z where k.kcp ~ '^\d{5}$' and z.prefijo = left(k.kcp, 2)) zcp, coalesce(a.kdirs, 0) kdirs, coalesce(a.ktel, false) ktel, coalesce(a.kcor, false) kcor,
           coalesce(a.kprop, false) kprop, coalesce(a.kigual, false) kigual, coalesce(n.nm, 0) nm, coalesce(n.nm, 0) > 0 pm, coalesce(n.mnif, false) mnif, coalesce(n.mdir, false) mdir,
           exists (select 1 from public.conta_erp10_tercero_importado t where t.account_id = m.account_id and public.party_nif(t.nif) = m.nif and public._conta_telefono(t.telefono) is not null) ttel,
           exists (select 1 from public.conta_gc_cliente g where g.account_id = m.account_id and public._conta_nombre_comparar(g.nombre, m.nombre) = 'igual') gcn
      from m
      left join lateral (select nullif(btrim(f.fiscal_postal_code), '') cpf, nullif(btrim(f.fiscal_city), '') ciuf from public.customer_fiscal f where f.party_id = m.id) fz on true
      left join lateral (select k.codigo, nullif(btrim(k.direccion), '') kdir, btrim(k.codigo_postal) kcp, nullif(btrim(k.poblacion), '') kpob from public.conta_cegid_cliente k
                          where k.account_id = m.account_id and public.party_nif(k.nif) = m.nif order by (nullif(btrim(k.direccion), '') is null), (k.company_id <> m.company_id), k.codigo desc limit 1) k on true
      left join lateral (select count(distinct regexp_replace(upper(public._conta_sin_tildes(k.direccion)), '[^A-Z0-9]', '', 'g')) kdirs, bool_or(exists (select 1 from regexp_split_to_table(coalesce(k.telefonos, ''), '[,;/]|\s{2,}|\s-\s') t where public._conta_telefono(t) is not null)) ktel,
                                bool_or(public._conta_correo_ok(btrim(k.email))) kcor, bool_or(lower(btrim(k.email)) in (select lower(btrim(c.email)) from public.company c where c.account_id = m.account_id)) kprop,
                                bool_or(public._conta_nombre_comparar(k.nombre_fiscal, m.nombre) = 'igual') kigual
                           from public.conta_cegid_cliente k where k.account_id = m.account_id and public.party_nif(k.nif) = m.nif) a on true
      left join lateral (select count(distinct coalesce(public.party_nif(k.nif), k.codigo::text)) nm, bool_or(public._conta_nif_clase(public.party_nif(k.nif)) <> '') mnif,
                                bool_or(btrim(k.direccion) ~ '[[:alpha:]]{3}' and btrim(k.codigo_postal) ~ '^\d{5}$' and nullif(btrim(k.poblacion), '') is not null) mdir
                           from public.conta_cegid_cliente k where k.account_id = m.account_id and public._conta_nombre_comparar(k.nombre_fiscal, m.nombre) = 'igual') n on true
  )
select clave, valor from (
  select 1 o, 'incompletos' clave, count(*) filter (where true)::text valor from x
  union all select 2, 'sin dirección', count(*) filter (where d)::text from x
  union all select 3, 'sin dirección · NIF que no vale', count(*) filter (where d and clase = '')::text from x
  union all select 4, 'sin dirección · NIF vacío', count(*) filter (where d and nif is null)::text from x
  union all select 5, 'sin dirección · ERP10 por NIF', count(*) filter (where d and pn)::text from x
  union all select 6, 'ERP10 por NIF · calle vacía', count(*) filter (where d and pn and kdir is null)::text from x
  union all select 7, 'ERP10 por NIF · calle sin cifras', count(*) filter (where d and pn and kdir !~ '\d')::text from x
  union all select 8, 'ERP10 por NIF · calle de menos de 9 letras', count(*) filter (where d and pn and length(kdir) < 9)::text from x
  union all select 9, 'ERP10 por NIF · calle con cinco cifras seguidas', count(*) filter (where d and pn and kdir ~ '\m\d{5}\M')::text from x
  union all select 10, 'ERP10 por NIF · código postal con cinco cifras', count(*) filter (where d and pn and kcp ~ '^\d{5}$')::text from x
  union all select 11, 'ERP10 por NIF · código postal de una provincia', count(*) filter (where d and pn and zcp)::text from x
  union all select 12, 'ERP10 por NIF · sin población', count(*) filter (where d and pn and kpob is null)::text from x
  union all select 13, 'ERP10 por NIF · población rara', count(*) filter (where d and pn and kpob is not null and not (length(kpob) between 2 and 80 and kpob ~ '^[[:alpha:]]'))::text from x
  union all select 14, 'ERP10 por NIF · la calle de la ficha no es la misma', count(*) filter (where d and pn and calle is not null and regexp_replace(upper(public._conta_sin_tildes(calle)), '[^A-Z0-9]', '', 'g') <> regexp_replace(upper(public._conta_sin_tildes(kdir)), '[^A-Z0-9]', '', 'g'))::text from x
  union all select 15, 'ERP10 por NIF · la calle de la ficha y la de ERP10 empiezan igual', count(*) filter (where d and pn and calle is not null and left(regexp_replace(upper(public._conta_sin_tildes(calle)), '[^A-Z0-9]', '', 'g'), 10) = left(regexp_replace(upper(public._conta_sin_tildes(kdir)), '[^A-Z0-9]', '', 'g'), 10))::text from x
  union all select 16, 'ERP10 por NIF · otro código postal en la ficha', count(*) filter (where d and pn and cpf is not null and cpf <> kcp)::text from x
  union all select 17, 'ERP10 por NIF · otra ciudad en la ficha', count(*) filter (where d and pn and ciuf is not null and regexp_replace(upper(public._conta_sin_tildes(ciuf)), '[^A-Z0-9]', '', 'g') <> regexp_replace(upper(public._conta_sin_tildes(kpob)), '[^A-Z0-9]', '', 'g'))::text from x
  union all select 18, 'ERP10 por NIF · código postal, población y calle con texto', count(*) filter (where d and pn and zcp and kpob is not null and kdir ~ '[[:alpha:]]{3}')::text from x
  union all select 19, 'ERP10 por NIF · lo mismo y calle con cifras', count(*) filter (where d and pn and zcp and kpob is not null and kdir ~ '[[:alpha:]]{3}' and kdir ~ '\d')::text from x
  union all select 20, 'ERP10 por NIF · más de una dirección distinta', count(*) filter (where d and pn and kdirs > 1)::text from x
  union all select 21, 'ERP10 por NIF · mismo nombre', count(*) filter (where d and pn and kigual)::text from x
  union all select 22, 'sin dirección · ERP10 solo por nombre', count(*) filter (where d and not pn and pm)::text from x
  union all select 23, 'ERP10 solo por nombre · una sola ficha', count(*) filter (where d and not pn and pm and nm = 1)::text from x
  union all select 24, 'ERP10 solo por nombre · con NIF válido', count(*) filter (where d and not pn and pm and mnif)::text from x
  union all select 25, 'ERP10 solo por nombre · dirección completa', count(*) filter (where d and not pn and pm and mdir)::text from x
  union all select 26, 'ni por NIF ni por nombre', count(*) filter (where d and not pn and not pm)::text from x
  union all select 27, 'NIF que no vale, todos', count(*) filter (where clase = '')::text from x
  union all select 28, 'NIF que no vale · ocho o nueve cifras y letras', count(*) filter (where clase = '' and length(nif) = 9)::text from x
  union all select 29, 'NIF que no vale · otra ficha de ERP10 con su nombre y NIF válido', count(*) filter (where clase = '' and mnif)::text from x
  union all select 30, 'sin teléfono', count(*) filter (where f_tel)::text from x
  union all select 31, 'sin teléfono · uno que vale en ERP10 por NIF', count(*) filter (where f_tel and ktel)::text from x
  union all select 32, 'sin teléfono · uno que vale en las contabilidades de ERP10', count(*) filter (where f_tel and ttel)::text from x
  union all select 33, 'sin teléfono · cliente de GoCardless con el mismo nombre', count(*) filter (where f_tel and gcn)::text from x
  union all select 34, 'sin dirección · cliente de GoCardless con el mismo nombre', count(*) filter (where d and gcn)::text from x
  union all select 35, 'sin correo · uno que vale en ERP10 por NIF', count(*) filter (where f_correo and kcor)::text from x
  union all select 36, 'sin correo · en ERP10, del propio despacho', count(*) filter (where f_correo and kprop)::text from x
  union all select 37, 'sin correo · cliente de GoCardless con el mismo nombre', count(*) filter (where f_correo and gcn)::text from x
) y order by o;
