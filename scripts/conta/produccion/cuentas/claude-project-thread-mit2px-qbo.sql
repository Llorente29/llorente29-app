-- scripts/conta/produccion/cuentas/claude-project-thread-mit2px-qbo.sql
--
-- FC2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS (T11): cuántos clientes con facturación tienen cada
-- dato de su ficha vacío, cuántos rellena la 2130 (la misma consulta que ella), de qué fuente y a cuántos les sigue faltando.
-- Y la huella de todas las fichas de la cuenta (regla 31).
with
  et(id, et) as (values ('58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid, 'QBO')),
  emp as (select c.id, c.account_id from public.company c join et on et.id = c.id),
  pob as (  -- los clientes con facturación: con una factura emitida de la empresa o con una cuota viva
    select e.id as company_id, e.account_id, p.id as party_id, nullif(btrim(p.tax_id), '') as tax_id
      from emp e join public.party p on p.account_id = e.account_id and p.archived_at is null -- quieta: las fichas y sus fuentes no se trabajan mientras se ensaya; si algo cambia, el ensayo para y se repite
     where exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.id and i.status = 'emitida')
        or exists (select 1 from public.conta_linea l where l.company_id = e.id and l.party_id = p.id and l.desde <= current_date and (l.hasta is null or l.hasta >= date_trunc('month', current_date)))
  ),
  propios as (  -- los correos de las sociedades del despacho: nunca son los de un cliente
    select e.id as company_id, lower(btrim(c.email)) as correo from emp e join public.company c on c.account_id = e.account_id and c.id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') where c.email is not null
  ),
  comp as (  -- 1 · «Datos de los clientes»: solo lo que se arregla solo
    select e.id as company_id, d.party_id, x ->> 'campo' as campo, nullif(btrim(x ->> 'propuesta'), '') as valor
      from emp e cross join lateral public._conta_clientes_datos(e.id) d cross join lateral jsonb_array_elements(d.datos) x
     where x ->> 'estado' = 'solo'
  ),
  crudo as (
    select company_id, party_id, 1 as prio, 'Datos de los clientes' as fuente, max(valor) filter (where campo = 'nif') nif, max(valor) filter (where campo = 'nombre') nombre,
           max(valor) filter (where campo = 'calle') calle, max(valor) filter (where campo = 'cp') cp, max(valor) filter (where campo = 'ciudad') ciudad,
           max(valor) filter (where campo = 'correo') correo, max(valor) filter (where campo = 'telefono') telefono
      from comp group by 1, 2
    union all  -- 2 · su última factura emitida de la empresa
    select * from (select distinct on (i.company_id, i.party_id) i.company_id, i.party_id, 2, 'Su última factura', i.customer ->> 'nif', i.customer ->> 'nombre', i.customer ->> 'calle', i.customer ->> 'cp',
                          i.customer ->> 'ciudad', null::text, null::text
                     from emp e join public.customer_invoice i on i.company_id = e.id -- quieta: las fichas y sus fuentes no se trabajan mientras se ensaya; si algo cambia, el ensayo para y se repite
                    where i.status = 'emitida' and i.party_id is not null order by i.company_id, i.party_id, i.issue_date desc, i.id) f
    union all  -- 3 · la copia de ERP10 (Cegid) de las dos sociedades del despacho, por el NIF; primero la de la propia empresa
    select * from (select distinct on (b.company_id, b.party_id) b.company_id, b.party_id, 3, 'Cegid (mismo NIF)', null::text, k.nombre_fiscal, k.direccion, k.codigo_postal, k.poblacion, k.email,
                          (select t from regexp_split_to_table(coalesce(k.telefonos, ''), '[,;/]|\s{2,}|\s-\s') t where public._conta_telefono(t) is not null limit 1)
                     from pob b join public.conta_cegid_cliente k on k.account_id = b.account_id and public.party_nif(k.nif) = b.tax_id and public._conta_nif_clase(b.tax_id) <> '' -- quieta: las fichas y sus fuentes no se trabajan mientras se ensaya; si algo cambia, el ensayo para y se repite
                    order by b.company_id, b.party_id, (nullif(btrim(k.direccion), '') is null), (k.company_id <> b.company_id), k.codigo desc) k
    union all  -- 4 · su propia empresa, la que el despacho le lleva (los datos con los que presenta sus impuestos)
    select * from (select distinct on (b.company_id, b.party_id) b.company_id, b.party_id, 4, 'Su empresa en Sumied', null::text, c.legal_name,
                          btrim(concat_ws(' ', nullif(btrim(c.fiscal_street_type), ''), nullif(btrim(c.fiscal_street), ''), nullif(btrim(c.fiscal_number), ''), nullif(btrim(c.fiscal_extra), ''))),
                          c.fiscal_postal_code, c.fiscal_city, c.email, c.phone
                     from pob b join public.conta_despacho_empresa d on d.account_id = b.account_id and d.party_id = b.party_id -- quieta: las fichas y sus fuentes no se trabajan mientras se ensaya; si algo cambia, el ensayo para y se repite
                     join public.company c on c.id = d.company_id and c.id <> b.company_id and c.fiscal_country = 'ES' and public.party_nif(c.tax_id) = b.tax_id
                    order by b.company_id, b.party_id, c.id) c
    union all  -- 5 · su ficha de Bitrix24
    select b.company_id, b.party_id, 5, 'Bitrix24', coalesce(nullif(g.ficha ->> 'nifEnCrm', ''), g.ficha ->> 'nif'), public.conta_nombre_fiscal_partir(g.ficha ->> 'nombre') ->> 'nombre',
           d.v ->> 'calle', coalesce(d.v ->> 'cp', g.ficha ->> 'cp'), coalesce(nullif(btrim(g.ficha ->> 'poblacion'), ''), d.v ->> 'ciudad'),
           (select t #>> '{}' from jsonb_array_elements(case when jsonb_typeof(g.ficha -> 'correos') = 'array' then g.ficha -> 'correos' else '[]' end) t where public._conta_correo_ok(t #>> '{}') limit 1),
           (select t #>> '{}' from jsonb_array_elements(case when jsonb_typeof(g.ficha -> 'telefonos') = 'array' then g.ficha -> 'telefonos' else '[]' end) t where public._conta_telefono(t #>> '{}') is not null limit 1)
      from pob b join public.conta_gestoria_cliente g on g.party_id = b.party_id and g.account_id = b.account_id -- quieta: las fichas y sus fuentes no se trabajan mientras se ensaya; si algo cambia, el ensayo para y se repite
      cross join lateral (select public.conta_direccion_partir(g.ficha ->> 'calle', g.ficha ->> 'cp') v) d
    union all  -- 6 · sus empresas y contactos de Bitrix24 unidos a la ficha (correo y teléfono)
    select b.company_id, b.party_id, 6, 'Bitrix24', null, null, null, null, null,
           (select f.correo from public.conta_crm_fuente f where f.account_id = b.account_id and f.party_id = b.party_id and f.borrado_externo_at is null and public._conta_correo_ok(f.correo) order by (f.tipo <> 'company'), f.externo_id limit 1),
           (select f.telefono from public.conta_crm_fuente f where f.account_id = b.account_id and f.party_id = b.party_id and f.borrado_externo_at is null and public._conta_telefono(f.telefono) is not null order by (f.tipo <> 'company'), f.externo_id limit 1)
      from pob b
  ),
  src as (  -- lo que vale de cada fuente
    select r.company_id, r.party_id, r.prio, r.fuente, case when public._conta_nif_clase(r.nif) <> '' then public.party_nif(r.nif) end nif, nullif(btrim(regexp_replace(r.nombre, '\s+', ' ', 'g')), '') nombre,
           case when btrim(r.calle) ~ '\d' and length(btrim(r.calle)) between 9 and 200 and r.calle !~ '\m\d{5}\M' then btrim(regexp_replace(r.calle, '\s+', ' ', 'g')) end calle,
           case when btrim(r.cp) ~ '^\d{5}$' and exists (select 1 from public.conta_provincia_cp z where z.prefijo = left(btrim(r.cp), 2)) then btrim(r.cp) end cp,
           case when length(btrim(r.ciudad)) between 2 and 80 and r.ciudad ~ '^[[:alpha:]]' then btrim(r.ciudad) end ciudad,
           case when public._conta_correo_ok(btrim(r.correo)) and not exists (select 1 from propios o where o.company_id = r.company_id and o.correo = lower(btrim(r.correo))) then lower(btrim(r.correo)) end correo,
           public._conta_telefono(r.telefono) telefono
      from crudo r
  ),
  inec as (  -- los códigos postales de un solo municipio (INE)
    select cp, min(m) as ciudad from (select cp, unnest(public._conta_cp_municipios(cp)) m from (select distinct cp from src where cp is not null union select distinct btrim(fiscal_postal_code) from public.customer_fiscal where account_id in (select account_id from emp)) q
      where cp ~ '^\d{5}$') y group by cp having count(*) = 1
  ),
  fi as (  -- la ficha
    select b.company_id, b.account_id, b.party_id, f.party_id is not null as habia_fila, b.tax_id nif, nullif(btrim(f.legal_name), '') nombre, f.entity_kind tipo, nullif(btrim(f.fiscal_street), '') calle,
           nullif(btrim(f.fiscal_postal_code), '') cp, nullif(btrim(f.fiscal_city), '') ciudad, nullif(btrim(f.fiscal_province), '') provincia, nullif(btrim(f.email), '') correo, nullif(btrim(f.phone), '') telefono,
           coalesce(f.country_code, 'ES') = 'ES' as espana
      from pob b left join public.customer_fiscal f on f.party_id = b.party_id
  ),
  dir as (  -- la dirección sale entera de una sola fuente, y lo que la ficha ya tenga tiene que decir lo mismo
    select distinct on (fi.company_id, fi.party_id) fi.company_id, fi.party_id, s.fuente, s.calle, s.cp, coalesce(s.ciudad, m.ciudad) ciudad
      from fi join src s on s.company_id = fi.company_id and s.party_id = fi.party_id left join inec m on m.cp = coalesce(fi.cp, s.cp)
     where fi.espana and (fi.calle is null or fi.cp is null)
       and coalesce(fi.calle, s.calle) is not null and coalesce(fi.cp, s.cp) is not null and coalesce(fi.ciudad, s.ciudad, m.ciudad) is not null
       and (fi.calle is null or regexp_replace(upper(public._conta_sin_tildes(fi.calle)), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(public._conta_sin_tildes(s.calle)), '[^A-Z0-9]', '', 'g'))
       and (fi.cp is null or fi.cp = s.cp)
       and (fi.ciudad is null or upper(public._conta_sin_tildes(fi.ciudad)) = upper(public._conta_sin_tildes(coalesce(s.ciudad, m.ciudad))))
     order by fi.company_id, fi.party_id, s.prio
  ),
  plan0 as (
    select fi.*, n.v n_nif0, n.f f_nif, o.v n_nombre, o.f f_nombre, case when fi.calle is null then d.calle end n_calle, case when fi.cp is null then d.cp end n_cp,
           case when fi.ciudad is null and fi.espana then coalesce(d.ciudad, case when fi.calle is not null then m.ciudad end) end n_ciudad, coalesce(d.fuente, 'El código postal') f_dir,
           c.v n_correo, c.f f_correo, t.v n_telefono, t.f f_telefono
      from fi left join dir d on d.company_id = fi.company_id and d.party_id = fi.party_id left join inec m on m.cp = fi.cp
      left join lateral (select s.nif v, s.fuente f from src s where s.company_id = fi.company_id and s.party_id = fi.party_id and s.nif is not null and fi.nif is null order by s.prio limit 1) n on true
      left join lateral (select s.nombre v, s.fuente f from src s where s.company_id = fi.company_id and s.party_id = fi.party_id and s.nombre is not null and fi.nombre is null order by s.prio limit 1) o on true
      left join lateral (select s.correo v, s.fuente f from src s where s.company_id = fi.company_id and s.party_id = fi.party_id and s.correo is not null and fi.correo is null order by s.prio limit 1) c on true
      left join lateral (select s.telefono v, s.fuente f from src s where s.company_id = fi.company_id and s.party_id = fi.party_id and s.telefono is not null and fi.telefono is null order by s.prio limit 1) t on true
  ),
  plan1 as (  -- un NIF que ya tiene otra ficha, o que saldría en dos, no se pone
    select plan0.*, case when n_nif0 is not null and count(*) over (partition by company_id, n_nif0) = 1
                          and not exists (select 1 from public.party q where q.account_id = plan0.account_id and q.id <> plan0.party_id and q.tax_id = n_nif0) then n_nif0 end n_nif
      from plan0
  ),
  plan as (
    select plan1.*,
           case when tipo is null then case public._conta_nif_clase(coalesce(nif, n_nif)) when 'cif' then 'company' when '' then null
                                            else case when public._conta_es_sociedad(coalesce(nombre, n_nombre)) then null else 'self_employed' end end end n_tipo,
           case when provincia is null and espana and coalesce(cp, n_cp) ~ '^\d{5}$' then (select z.provincia from public.conta_provincia_cp z where z.prefijo = left(coalesce(cp, n_cp), 2)) end n_provincia
      from plan1
  )
select clave, valor from (
  select 10 o, e.et || ' · clientes con facturación' clave, (select count(*) from plan p where p.company_id = e.id)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 11 o, e.et || ' · con una factura emitida en 2026' clave, (select count(*) from plan p where p.company_id = e.id and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 12 o, e.et || ' · ficha completa, los nueve datos' clave, (select count(*) from plan p where p.company_id = e.id and p.nif is not null and p.nombre is not null and p.tipo is not null and p.calle is not null and p.cp is not null and p.ciudad is not null and p.provincia is not null and p.correo is not null and p.telefono is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 13 o, e.et || ' · con lo que pide emitir' clave, (select count(*) from plan p where p.company_id = e.id and p.nif is not null and p.nombre is not null and p.calle is not null and p.cp is not null and p.ciudad is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 14 o, e.et || ' · ficha completa con la tanda' clave, (select count(*) from plan p where p.company_id = e.id and coalesce(p.nif, p.n_nif) is not null and coalesce(p.nombre, p.n_nombre) is not null and coalesce(p.tipo, p.n_tipo) is not null and coalesce(p.calle, p.n_calle) is not null and coalesce(p.cp, p.n_cp) is not null and coalesce(p.ciudad, p.n_ciudad) is not null and coalesce(p.provincia, p.n_provincia) is not null and coalesce(p.correo, p.n_correo) is not null and coalesce(p.telefono, p.n_telefono) is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 15 o, e.et || ' · sin fila en conta_cobro_cliente' clave, (select count(*) from plan p where p.company_id = e.id and not exists (select 1 from public.conta_cobro_cliente c where c.company_id = e.id and c.party_id = p.party_id))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 16 o, e.et || ' · de fuera de España' clave, (select count(*) from plan p where p.company_id = e.id and not p.espana)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 20 o, e.et || ' · nif: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.nif is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 21 o, e.et || ' · nif: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_nif is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 22 o, e.et || ' · nif: sigue faltando a uno facturado en 2026' clave, (select count(*) from plan p where p.company_id = e.id and p.nif is null and p.n_nif is null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 24 o, e.et || ' · nombre: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.nombre is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 25 o, e.et || ' · nombre: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_nombre is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 26 o, e.et || ' · nombre: sigue faltando a uno facturado en 2026' clave, (select count(*) from plan p where p.company_id = e.id and p.nombre is null and p.n_nombre is null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 28 o, e.et || ' · tipo: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.tipo is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 29 o, e.et || ' · tipo: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_tipo is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 30 o, e.et || ' · tipo: sigue faltando a uno facturado en 2026' clave, (select count(*) from plan p where p.company_id = e.id and p.tipo is null and p.n_tipo is null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 32 o, e.et || ' · calle: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.calle is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 33 o, e.et || ' · calle: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_calle is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 75, e.et || ' · calle: de Datos de los clientes', (select count(*) from plan p where p.company_id = e.id and p.n_calle is not null and p.f_dir = 'Datos de los clientes')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 76, e.et || ' · calle: de Su última factura', (select count(*) from plan p where p.company_id = e.id and p.n_calle is not null and p.f_dir = 'Su última factura')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 77, e.et || ' · calle: de Cegid (mismo NIF)', (select count(*) from plan p where p.company_id = e.id and p.n_calle is not null and p.f_dir = 'Cegid (mismo NIF)')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 78, e.et || ' · calle: de Su empresa en Sumied', (select count(*) from plan p where p.company_id = e.id and p.n_calle is not null and p.f_dir = 'Su empresa en Sumied')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 79, e.et || ' · calle: de Bitrix24', (select count(*) from plan p where p.company_id = e.id and p.n_calle is not null and p.f_dir = 'Bitrix24')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 34 o, e.et || ' · calle: sigue faltando a uno facturado en 2026' clave, (select count(*) from plan p where p.company_id = e.id and p.calle is null and p.n_calle is null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 36 o, e.et || ' · cp: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.cp is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 37 o, e.et || ' · cp: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_cp is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 38 o, e.et || ' · cp: sigue faltando a uno facturado en 2026' clave, (select count(*) from plan p where p.company_id = e.id and p.cp is null and p.n_cp is null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 40 o, e.et || ' · ciudad: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.ciudad is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 41 o, e.et || ' · ciudad: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_ciudad is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 42 o, e.et || ' · ciudad: sigue faltando a uno facturado en 2026' clave, (select count(*) from plan p where p.company_id = e.id and p.ciudad is null and p.n_ciudad is null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 44 o, e.et || ' · provincia: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.provincia is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 45 o, e.et || ' · provincia: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_provincia is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 46 o, e.et || ' · provincia: sigue faltando a uno facturado en 2026' clave, (select count(*) from plan p where p.company_id = e.id and p.provincia is null and p.n_provincia is null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 48 o, e.et || ' · correo: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.correo is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 49 o, e.et || ' · correo: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_correo is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 95, e.et || ' · correo: de Datos de los clientes', (select count(*) from plan p where p.company_id = e.id and p.n_correo is not null and p.f_correo = 'Datos de los clientes')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 96, e.et || ' · correo: de Su última factura', (select count(*) from plan p where p.company_id = e.id and p.n_correo is not null and p.f_correo = 'Su última factura')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 97, e.et || ' · correo: de Cegid (mismo NIF)', (select count(*) from plan p where p.company_id = e.id and p.n_correo is not null and p.f_correo = 'Cegid (mismo NIF)')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 98, e.et || ' · correo: de Su empresa en Sumied', (select count(*) from plan p where p.company_id = e.id and p.n_correo is not null and p.f_correo = 'Su empresa en Sumied')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 99, e.et || ' · correo: de Bitrix24', (select count(*) from plan p where p.company_id = e.id and p.n_correo is not null and p.f_correo = 'Bitrix24')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 50 o, e.et || ' · correo: sigue faltando a uno facturado en 2026' clave, (select count(*) from plan p where p.company_id = e.id and p.correo is null and p.n_correo is null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 52 o, e.et || ' · telefono: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.telefono is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 53 o, e.et || ' · telefono: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_telefono is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 100, e.et || ' · telefono: de Datos de los clientes', (select count(*) from plan p where p.company_id = e.id and p.n_telefono is not null and p.f_telefono = 'Datos de los clientes')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 101, e.et || ' · telefono: de Su última factura', (select count(*) from plan p where p.company_id = e.id and p.n_telefono is not null and p.f_telefono = 'Su última factura')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 102, e.et || ' · telefono: de Cegid (mismo NIF)', (select count(*) from plan p where p.company_id = e.id and p.n_telefono is not null and p.f_telefono = 'Cegid (mismo NIF)')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 103, e.et || ' · telefono: de Su empresa en Sumied', (select count(*) from plan p where p.company_id = e.id and p.n_telefono is not null and p.f_telefono = 'Su empresa en Sumied')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 104, e.et || ' · telefono: de Bitrix24', (select count(*) from plan p where p.company_id = e.id and p.n_telefono is not null and p.f_telefono = 'Bitrix24')::text from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 54 o, e.et || ' · telefono: sigue faltando a uno facturado en 2026' clave, (select count(*) from plan p where p.company_id = e.id and p.telefono is null and p.n_telefono is null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 17 o, e.et || ' · con lo que pide emitir, con la tanda' clave, (select count(*) from plan p where p.company_id = e.id and coalesce(p.nif, p.n_nif) is not null and coalesce(p.nombre, p.n_nombre) is not null and coalesce(p.calle, p.n_calle) is not null and coalesce(p.cp, p.n_cp) is not null and coalesce(p.ciudad, p.n_ciudad) is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 18 o, e.et || ' · facturados en 2026 completos con la tanda' clave, (select count(*) from plan p where p.company_id = e.id and coalesce(p.nif, p.n_nif) is not null and coalesce(p.nombre, p.n_nombre) is not null and coalesce(p.tipo, p.n_tipo) is not null and coalesce(p.calle, p.n_calle) is not null and coalesce(p.cp, p.n_cp) is not null and coalesce(p.ciudad, p.n_ciudad) is not null and coalesce(p.provincia, p.n_provincia) is not null and coalesce(p.correo, p.n_correo) is not null and coalesce(p.telefono, p.n_telefono) is not null and exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.party_id and i.status = 'emitida' and i.issue_date >= date '2026-01-01'))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 19 o, e.et || ' · recordatorios de hoy parados por no tener correo' clave, (select count(*) from public.conta_recordatorios_por_mandar(null, 1000) r where r ->> 'empresa_id' = e.id::text and r ->> 'sin' = 'sin_correo')::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 180, 'la cuenta · huella de sus fichas', left(md5(string_agg(p.id || '|' || coalesce(p.tax_id, '') || '|' || concat_ws('|', coalesce(f.legal_name, ''), coalesce(f.entity_kind, ''), coalesce(f.tax_id_type, ''), coalesce(f.fiscal_street, ''), coalesce(f.fiscal_postal_code, ''), coalesce(f.fiscal_city, ''), coalesce(f.fiscal_province, ''), coalesce(f.email, ''), coalesce(f.phone, ''), (f.party_id is not null)::text), ';' order by p.id)), 16) from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.account_id in (select account_id from emp) -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 181, 'la cuenta · datos apuntados', count(*)::text from public.conta_cliente_dato_cambio where account_id in (select account_id from emp) -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
) x order by o, clave;
