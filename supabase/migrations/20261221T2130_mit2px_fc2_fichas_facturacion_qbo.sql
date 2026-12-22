-- supabase/migrations/20261221T2130_mit2px_fc2_fichas_facturacion_qbo.sql
--
-- FC2 · DATOS de QBO (Julio, 21/12: «es muy importante que las fichas de clientes que tienen facturación estén completas», y
-- después «igual pero en QBO»). Solo la empresa de QBO (58e574ec-…). Es lo del FC1 con más fuentes: más de la mitad de estos
-- clientes no tienen fila en conta_cobro_cliente y «Datos de los clientes» no los mira.
--
-- Rellena los HUECOS de la ficha de cada cliente con una factura emitida o una cuota viva: NIF, nombre fiscal, tipo, calle,
-- código postal, ciudad, provincia, correo y teléfono. Nunca pisa un dato que ya está. Por orden, de dónde sale cada uno:
--   1) «Datos de los clientes» (_conta_clientes_datos, R23h), solo lo que allí «se arregla solo»;
--   2) su última factura emitida; 3) la copia de ERP10 (Cegid) de las dos sociedades del despacho, por el mismo NIF;
--   4) su propia empresa en Sumied, por el mismo NIF; 5) y 6) sus fichas de Bitrix24;
--   7) la ciudad, por el código postal si es de un solo municipio (INE); la provincia, por el código postal; el tipo, por el NIF.
-- La dirección sale entera de UNA fuente y solo si queda completa; si la ficha ya tiene una parte, la fuente tiene que decir
-- lo mismo en esa parte. Un NIF que ya tiene otra ficha no se pone, ni un correo que sea el de las sociedades del despacho.
-- Lo que no tiene fuente se queda vacío: hay que pedírselo al cliente. Por SQL: ningún valor se escribe en este fichero.
-- Cada dato queda apuntado en conta_cliente_dato_cambio (como «solo»: lo que elija una persona manda) con el mismo lote.
--
-- destruye: insert y update sobre customer_fiscal y party (solo campos vacíos) e insert en conta_cliente_dato_cambio. Por eso
-- pide autorizo. Con su respaldo (conta_respaldo_fc2_ficha). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T2130_mit2px_fc2_fichas_facturacion_qbo.down.sql

create table if not exists public.conta_respaldo_fc2_ficha (
  party_id    uuid primary key,
  company_id  uuid not null,
  habia_fila  boolean not null,
  tax_id_type text,
  lote        uuid not null,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_fc2_ficha is
  'FC2 · Las fichas de QBO a las que la 2130 rellenó algún hueco (el valor de cada dato está en conta_cliente_dato_cambio, por su lote): para la vuelta atrás.';
alter table public.conta_respaldo_fc2_ficha enable row level security;
revoke all on public.conta_respaldo_fc2_ficha from public, anon, authenticated;

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Julio (21/12, FC2)';
  v_lote  constant uuid := gen_random_uuid();
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'FC2 · 2130: la empresa de QBO no está en esta base (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_fc2_ficha) then
    raise exception 'FC2 · 2130: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  create temp table _fc2 on commit drop as
  with
  emp as (select c.id, c.account_id from public.company c where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
  pob as (  -- los clientes con facturación: con una factura emitida de la empresa o con una cuota viva
    select e.id as company_id, e.account_id, p.id as party_id, nullif(btrim(p.tax_id), '') as tax_id
      from emp e join public.party p on p.account_id = e.account_id and p.archived_at is null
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
                     from emp e join public.customer_invoice i on i.company_id = e.id
                    where i.status = 'emitida' and i.party_id is not null order by i.company_id, i.party_id, i.issue_date desc, i.id) f
    union all  -- 3 · la copia de ERP10 (Cegid) de las dos sociedades del despacho, por el NIF; primero la de la propia empresa
    select * from (select distinct on (b.company_id, b.party_id) b.company_id, b.party_id, 3, 'Cegid (mismo NIF)', null::text, k.nombre_fiscal, k.direccion, k.codigo_postal, k.poblacion, k.email,
                          (select t from regexp_split_to_table(coalesce(k.telefonos, ''), '[,;/]|\s{2,}|\s-\s') t where public._conta_telefono(t) is not null limit 1)
                     from pob b join public.conta_cegid_cliente k on k.account_id = b.account_id and public.party_nif(k.nif) = b.tax_id and public._conta_nif_clase(b.tax_id) <> ''
                    order by b.company_id, b.party_id, (nullif(btrim(k.direccion), '') is null), (k.company_id <> b.company_id), k.codigo desc) k
    union all  -- 4 · su propia empresa, la que el despacho le lleva (los datos con los que presenta sus impuestos)
    select * from (select distinct on (b.company_id, b.party_id) b.company_id, b.party_id, 4, 'Su empresa en Sumied', null::text, c.legal_name,
                          btrim(concat_ws(' ', nullif(btrim(c.fiscal_street_type), ''), nullif(btrim(c.fiscal_street), ''), nullif(btrim(c.fiscal_number), ''), nullif(btrim(c.fiscal_extra), ''))),
                          c.fiscal_postal_code, c.fiscal_city, c.email, c.phone
                     from pob b join public.conta_despacho_empresa d on d.account_id = b.account_id and d.party_id = b.party_id
                     join public.company c on c.id = d.company_id and c.id <> b.company_id and c.fiscal_country = 'ES' and public.party_nif(c.tax_id) = b.tax_id
                    order by b.company_id, b.party_id, c.id) c
    union all  -- 5 · su ficha de Bitrix24
    select b.company_id, b.party_id, 5, 'Bitrix24', coalesce(nullif(g.ficha ->> 'nifEnCrm', ''), g.ficha ->> 'nif'), public.conta_nombre_fiscal_partir(g.ficha ->> 'nombre') ->> 'nombre',
           d.v ->> 'calle', coalesce(d.v ->> 'cp', g.ficha ->> 'cp'), coalesce(nullif(btrim(g.ficha ->> 'poblacion'), ''), d.v ->> 'ciudad'),
           (select t #>> '{}' from jsonb_array_elements(case when jsonb_typeof(g.ficha -> 'correos') = 'array' then g.ficha -> 'correos' else '[]' end) t where public._conta_correo_ok(t #>> '{}') limit 1),
           (select t #>> '{}' from jsonb_array_elements(case when jsonb_typeof(g.ficha -> 'telefonos') = 'array' then g.ficha -> 'telefonos' else '[]' end) t where public._conta_telefono(t #>> '{}') is not null limit 1)
      from pob b join public.conta_gestoria_cliente g on g.party_id = b.party_id and g.account_id = b.account_id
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
  select * from plan
   where num_nonnulls(n_nif, n_nombre, n_tipo, n_calle, n_cp, n_ciudad, n_provincia, n_correo, n_telefono) > 0;

  insert into public.conta_respaldo_fc2_ficha (party_id, company_id, habia_fila, tax_id_type, lote)
  select a.party_id, v_e, a.habia_fila, f.tax_id_type, v_lote from _fc2 a left join public.customer_fiscal f on f.party_id = a.party_id;

  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
  select a.account_id, v_e, a.party_id, d.campo, null, d.valor, d.fuente, 'La ficha no lo tenía (fichas con facturación completas, Julio 21/12).', 'solo', v_lote, null, v_quien
    from _fc2 a cross join lateral (values
      ('nif', a.n_nif, a.f_nif), ('nombre', a.n_nombre, a.f_nombre), ('tipo', a.n_tipo, 'El NIF'), ('calle', a.n_calle, a.f_dir), ('cp', a.n_cp, a.f_dir), ('ciudad', a.n_ciudad, a.f_dir),
      ('provincia', a.n_provincia, 'El código postal'), ('correo', a.n_correo, a.f_correo), ('telefono', a.n_telefono, a.f_telefono)) d(campo, valor, fuente)
   where d.valor is not null;

  insert into public.customer_fiscal (party_id, account_id) select party_id, account_id from _fc2 where not habia_fila on conflict (party_id) do nothing;
  update public.customer_fiscal f
     set legal_name = coalesce(a.n_nombre, f.legal_name), entity_kind = coalesce(a.n_tipo, f.entity_kind), fiscal_street = coalesce(a.n_calle, f.fiscal_street),
         fiscal_postal_code = coalesce(a.n_cp, f.fiscal_postal_code), fiscal_city = coalesce(a.n_ciudad, f.fiscal_city), fiscal_province = coalesce(a.n_provincia, f.fiscal_province),
         email = coalesce(a.n_correo, f.email), phone = coalesce(a.n_telefono, f.phone),
         tax_id_type = case when a.n_nif is not null then coalesce(f.tax_id_type, 'nif_es') else f.tax_id_type end, updated_at = now()
    from _fc2 a where f.party_id = a.party_id;
  update public.party p set tax_id = a.n_nif, updated_at = now() from _fc2 a where p.id = a.party_id and a.n_nif is not null and p.tax_id is null;

  -- Lo apuntado es lo que hay en la ficha, dato a dato.
  select count(*) into v_n from public.conta_cliente_dato_cambio c where c.lote = v_lote and public._conta_cliente_dato_en_ficha(v_e, c.party_id, c.campo) is distinct from c.valor_nuevo;
  if v_n > 0 then raise exception 'FC2 · 2130: % datos apuntados no están en su ficha. No se toca nada.', v_n; end if;
end $$;
