-- scripts/conta/produccion/cuentas/claude-project-thread-mit2px.sql
--
-- FC1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. SOLO NÚMEROS (T11): cuántos clientes con facturación tienen cada
-- dato de su ficha vacío, cuántos rellena la 2100 (la misma consulta que ella) y, de los que no, su código de cliente, que
-- Julio busca en la app. De QBO solo se mide: la 2100 no la toca. Y la huella de todas las fichas de la cuenta (regla 31).
with
  et(id, et) as (values ('dc43e21d-2992-4eb3-a378-c867f86d6644'::uuid, 'la autónoma'), ('58e574ec-012a-4483-9f5b-3501cc023ba4'::uuid, 'QBO')),
  emp as (select c.id, c.account_id from public.company c join et on et.id = c.id),
  pob as (  -- los clientes con facturación: con una factura emitida de la empresa o con una cuota viva
    select e.id as company_id, e.account_id, p.id as party_id, p.tax_id, p.name
      from emp e join public.party p on p.account_id = e.account_id and p.archived_at is null
     where exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.id and i.status = 'emitida')
        or exists (select 1 from public.conta_linea l where l.company_id = e.id and l.party_id = p.id and l.desde <= current_date and (l.hasta is null or l.hasta >= date_trunc('month', current_date)))
  ),
  comp as (  -- la comparación de «Datos de los clientes»: solo lo que se arregla solo
    select e.id as company_id, d.party_id, d.codigo, x ->> 'campo' as campo, nullif(btrim(x ->> 'propuesta'), '') as valor, x ->> 'fuente' as fuente
      from emp e cross join lateral public._conta_clientes_datos(e.id) d cross join lateral jsonb_array_elements(d.datos) x
     where x ->> 'estado' = 'solo'
  ),
  cp1 as (
    select company_id, party_id, max(valor) filter (where campo = 'nif') nif, max(valor) filter (where campo = 'nombre') nombre, max(valor) filter (where campo = 'tipo') tipo,
           max(valor) filter (where campo = 'calle') calle, max(valor) filter (where campo = 'cp') cp, max(valor) filter (where campo = 'ciudad') ciudad,
           max(valor) filter (where campo = 'correo') correo, max(valor) filter (where campo = 'telefono') telefono,
           max(fuente) filter (where campo = 'calle') f_calle, max(fuente) filter (where campo = 'nif') f_nif, max(fuente) filter (where campo = 'nombre') f_nombre,
           max(fuente) filter (where campo = 'correo') f_correo, max(fuente) filter (where campo = 'telefono') f_telefono
      from comp group by 1, 2
  ),
  fac as (  -- lo que dice del cliente su última factura emitida de la empresa
    select distinct on (i.company_id, i.party_id) i.company_id, i.party_id, public.party_nif(i.customer ->> 'nif') nif, nullif(btrim(i.customer ->> 'nombre'), '') nombre,
           nullif(btrim(i.customer ->> 'calle'), '') calle, nullif(btrim(i.customer ->> 'cp'), '') cp, nullif(btrim(i.customer ->> 'ciudad'), '') ciudad
      from emp e join public.customer_invoice i on i.company_id = e.id
     where i.status = 'emitida' and i.party_id is not null order by i.company_id, i.party_id, i.issue_date desc, i.id
  ),
  fi as (  -- la ficha, y al lado cada fuente
    select b.company_id, b.account_id, b.party_id, f.party_id is not null as habia_fila,
           nullif(btrim(b.tax_id), '') nif, nullif(btrim(f.legal_name), '') nombre, f.entity_kind tipo, nullif(btrim(f.fiscal_street), '') calle, nullif(btrim(f.fiscal_postal_code), '') cp,
           nullif(btrim(f.fiscal_city), '') ciudad, nullif(btrim(f.fiscal_province), '') provincia, nullif(btrim(f.email), '') correo, nullif(btrim(f.phone), '') telefono,
           coalesce(f.country_code, 'ES') = 'ES' as espana,
           c.nif c_nif, c.nombre c_nombre, c.tipo c_tipo, c.calle c_calle, c.cp c_cp, c.ciudad c_ciudad, c.correo c_correo, c.telefono c_telefono,
           c.f_calle, c.f_nif, c.f_nombre, c.f_correo, c.f_telefono,
           case when public._conta_nif_clase(a.nif) <> '' then a.nif end a_nif, a.nombre a_nombre,
           case when a.calle ~ '\d' and strpos(a.calle, a.cp) = 0 then a.calle end a_calle,
           case when a.cp ~ '^\d{5}$' and exists (select 1 from public.conta_provincia_cp z where z.prefijo = left(a.cp, 2)) then a.cp end a_cp, a.ciudad a_ciudad
      from pob b left join public.customer_fiscal f on f.party_id = b.party_id
      left join cp1 c on c.company_id = b.company_id and c.party_id = b.party_id
      left join fac a on a.company_id = b.company_id and a.party_id = b.party_id
  ),
  dir as (  -- la dirección sale entera de una sola fuente, y lo que la ficha ya tenga tiene que decir lo mismo
    select fi.*,
           (calle is null or cp is null or ciudad is null) as sin_dir,
           coalesce(espana and c_calle is not null and coalesce(cp, c_cp) is not null and coalesce(ciudad, c_ciudad) is not null and (c_cp is not null or cp is not null)
             and (calle is null or n.q = n.qc) and (cp is null or cp = c_cp) and (ciudad is null or upper(public._conta_sin_tildes(ciudad)) = upper(public._conta_sin_tildes(c_ciudad))), false) as vale_c,
           coalesce(espana and a_calle is not null and a_cp is not null and a_ciudad is not null
             and (calle is null or n.q = n.qa) and (cp is null or cp = a_cp) and (ciudad is null or upper(public._conta_sin_tildes(ciudad)) = upper(public._conta_sin_tildes(a_ciudad))), false) as vale_a
      from fi cross join lateral (select regexp_replace(upper(public._conta_sin_tildes(calle)), '[^A-Z0-9]', '', 'g') q, regexp_replace(upper(public._conta_sin_tildes(c_calle)), '[^A-Z0-9]', '', 'g') qc,
                                         regexp_replace(upper(public._conta_sin_tildes(a_calle)), '[^A-Z0-9]', '', 'g') qa) n
  ),
  nuevo as (
    select dir.*,
           case when nif is null and not exists (select 1 from public.party o where o.account_id = dir.account_id and o.id <> dir.party_id and o.tax_id = coalesce(c_nif, a_nif)) then coalesce(c_nif, a_nif) end n_nif,
           case when nombre is null then coalesce(c_nombre, a_nombre) end n_nombre,
           case when sin_dir and calle is null then case when vale_c then c_calle when vale_a then a_calle end end n_calle,
           case when sin_dir and cp is null then case when vale_c then c_cp when vale_a then a_cp end end n_cp,
           case when sin_dir and ciudad is null then case when vale_c then c_ciudad when vale_a then a_ciudad end end n_ciudad,
           case when correo is null then c_correo end n_correo, case when telefono is null then c_telefono end n_telefono
      from dir
  ),
  plan as (
    select nuevo.*,
           case when tipo is null then case public._conta_nif_clase(coalesce(nif, n_nif)) when 'cif' then 'company' when '' then null
                                            else case when public._conta_es_sociedad(coalesce(nombre, n_nombre)) then null else 'self_employed' end end end n_tipo,
           case when provincia is null and espana and coalesce(cp, n_cp) ~ '^\d{5}$' then (select z.provincia from public.conta_provincia_cp z where z.prefijo = left(coalesce(cp, n_cp), 2)) end n_provincia
      from nuevo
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
  select 60, 'la autónoma · nif: sin rellenar, cliente ' || coalesce(k.codigo_cliente::text, 'sin código ' || row_number() over (order by p.party_id)), coalesce(k.codigo_cliente, 0)::text
    from plan p left join public.conta_cobro_cliente k on k.company_id = p.company_id and k.party_id = p.party_id
   where p.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and p.nif is null and p.n_nif is null -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 24 o, e.et || ' · nombre: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.nombre is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 25 o, e.et || ' · nombre: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_nombre is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 61, 'la autónoma · nombre: sin rellenar, cliente ' || coalesce(k.codigo_cliente::text, 'sin código ' || row_number() over (order by p.party_id)), coalesce(k.codigo_cliente, 0)::text
    from plan p left join public.conta_cobro_cliente k on k.company_id = p.company_id and k.party_id = p.party_id
   where p.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and p.nombre is null and p.n_nombre is null -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 28 o, e.et || ' · tipo: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.tipo is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 29 o, e.et || ' · tipo: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_tipo is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 62, 'la autónoma · tipo: sin rellenar, cliente ' || coalesce(k.codigo_cliente::text, 'sin código ' || row_number() over (order by p.party_id)), coalesce(k.codigo_cliente, 0)::text
    from plan p left join public.conta_cobro_cliente k on k.company_id = p.company_id and k.party_id = p.party_id
   where p.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and p.tipo is null and p.n_tipo is null -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 32 o, e.et || ' · calle: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.calle is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 33 o, e.et || ' · calle: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_calle is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 34 o, e.et || ' · calle: sin rellenar pero en otra fuente' clave, (select count(*) from plan p where p.company_id = e.id and p.calle is null and p.n_calle is null and exists (select 1 from public.conta_cegid_cliente k where k.account_id = p.account_id and k.company_id <> e.id and public.party_nif(k.nif) = p.nif and nullif(btrim(k.direccion), '') is not null))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 63, 'la autónoma · calle: sin rellenar, cliente ' || coalesce(k.codigo_cliente::text, 'sin código ' || row_number() over (order by p.party_id)), coalesce(k.codigo_cliente, 0)::text
    from plan p left join public.conta_cobro_cliente k on k.company_id = p.company_id and k.party_id = p.party_id
   where p.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and p.calle is null and p.n_calle is null -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 36 o, e.et || ' · cp: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.cp is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 37 o, e.et || ' · cp: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_cp is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 38 o, e.et || ' · cp: sin rellenar pero en otra fuente' clave, (select count(*) from plan p where p.company_id = e.id and p.cp is null and p.n_cp is null and exists (select 1 from public.conta_cegid_cliente k where k.account_id = p.account_id and k.company_id <> e.id and public.party_nif(k.nif) = p.nif and nullif(btrim(k.codigo_postal), '') is not null))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 64, 'la autónoma · cp: sin rellenar, cliente ' || coalesce(k.codigo_cliente::text, 'sin código ' || row_number() over (order by p.party_id)), coalesce(k.codigo_cliente, 0)::text
    from plan p left join public.conta_cobro_cliente k on k.company_id = p.company_id and k.party_id = p.party_id
   where p.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and p.cp is null and p.n_cp is null -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 40 o, e.et || ' · ciudad: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.ciudad is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 41 o, e.et || ' · ciudad: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_ciudad is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 42 o, e.et || ' · ciudad: sin rellenar pero en otra fuente' clave, (select count(*) from plan p where p.company_id = e.id and p.ciudad is null and p.n_ciudad is null and exists (select 1 from public.conta_cegid_cliente k where k.account_id = p.account_id and k.company_id <> e.id and public.party_nif(k.nif) = p.nif and nullif(btrim(k.poblacion), '') is not null))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 65, 'la autónoma · ciudad: sin rellenar, cliente ' || coalesce(k.codigo_cliente::text, 'sin código ' || row_number() over (order by p.party_id)), coalesce(k.codigo_cliente, 0)::text
    from plan p left join public.conta_cobro_cliente k on k.company_id = p.company_id and k.party_id = p.party_id
   where p.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and p.ciudad is null and p.n_ciudad is null -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 44 o, e.et || ' · provincia: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.provincia is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 45 o, e.et || ' · provincia: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_provincia is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 66, 'la autónoma · provincia: sin rellenar, cliente ' || coalesce(k.codigo_cliente::text, 'sin código ' || row_number() over (order by p.party_id)), coalesce(k.codigo_cliente, 0)::text
    from plan p left join public.conta_cobro_cliente k on k.company_id = p.company_id and k.party_id = p.party_id
   where p.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and p.provincia is null and p.n_provincia is null -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 48 o, e.et || ' · correo: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.correo is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 49 o, e.et || ' · correo: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_correo is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 50 o, e.et || ' · correo: sin rellenar pero en otra fuente' clave, (select count(*) from plan p where p.company_id = e.id and p.correo is null and p.n_correo is null and exists (select 1 from public.conta_crm_cliente_dato d where d.party_id = p.party_id and nullif(btrim(d.datos ->> 'correo'), '') is not null))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 67, 'la autónoma · correo: sin rellenar, cliente ' || coalesce(k.codigo_cliente::text, 'sin código ' || row_number() over (order by p.party_id)), coalesce(k.codigo_cliente, 0)::text
    from plan p left join public.conta_cobro_cliente k on k.company_id = p.company_id and k.party_id = p.party_id
   where p.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and p.correo is null and p.n_correo is null -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 52 o, e.et || ' · telefono: falta' clave, (select count(*) from plan p where p.company_id = e.id and p.telefono is null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 53 o, e.et || ' · telefono: lo rellena la tanda' clave, (select count(*) from plan p where p.company_id = e.id and p.n_telefono is not null)::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 54 o, e.et || ' · telefono: sin rellenar pero en otra fuente' clave, (select count(*) from plan p where p.company_id = e.id and p.telefono is null and p.n_telefono is null and exists (select 1 from public.conta_crm_cliente_dato d where d.party_id = p.party_id and nullif(btrim(d.datos ->> 'telefono'), '') is not null))::text valor from et e -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 68, 'la autónoma · telefono: sin rellenar, cliente ' || coalesce(k.codigo_cliente::text, 'sin código ' || row_number() over (order by p.party_id)), coalesce(k.codigo_cliente, 0)::text
    from plan p left join public.conta_cobro_cliente k on k.company_id = p.company_id and k.party_id = p.party_id
   where p.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and p.telefono is null and p.n_telefono is null -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 80, 'la cuenta · huella de sus fichas', left(md5(string_agg(p.id || '|' || coalesce(p.tax_id, '') || '|' || concat_ws('|', coalesce(f.legal_name, ''), coalesce(f.entity_kind, ''), coalesce(f.tax_id_type, ''), coalesce(f.fiscal_street, ''), coalesce(f.fiscal_postal_code, ''), coalesce(f.fiscal_city, ''), coalesce(f.fiscal_province, ''), coalesce(f.email, ''), coalesce(f.phone, ''), (f.party_id is not null)::text), ';' order by p.id)), 16) from public.party p left join public.customer_fiscal f on f.party_id = p.id where p.account_id in (select account_id from emp) -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
  union all
  select 81, 'la cuenta · datos apuntados', count(*)::text from public.conta_cliente_dato_cambio where account_id in (select account_id from emp) -- quieta: las fichas no se trabajan mientras se ensaya; si alguien toca una, el ensayo para y se repite
) x order by o, clave;
