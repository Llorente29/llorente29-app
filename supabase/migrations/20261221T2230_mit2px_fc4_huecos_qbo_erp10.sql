-- supabase/migrations/20261221T2230_mit2px_fc4_huecos_qbo_erp10.sql
--
-- FC4 · DATOS de QBO (Julio, 21/12: «¿no hay nada? ¿ni en ERP10 facturación, ni en Bitrix, ni en GoCardless?»). Sí lo había: la
-- 2130 descartó direcciones de ERP10 sin número en la calle, muy cortas o de un cliente repetido, y cogía el correo y el teléfono
-- de una sola de sus filas. Medido en el ensayo 50897412330: de las 47 sin dirección, 37 la tienen entera en ERP10 con su NIF.
--
-- Rellena solo HUECOS de las fichas de QBO con una factura emitida o una cuota viva: dirección, provincia, correo y teléfono.
-- Nunca pisa un dato. Por orden: 1) la facturación de ERP10 (Cegid) por el mismo NIF, primero la sociedad QBO y el código con la
-- factura más nueva (es la dirección con la que se le ha facturado siempre); 2) si el NIF de la ficha está mal escrito, el cliente
-- de ERP10 con el mismo nombre, si es uno solo y su NIF cambia en dos letras como mucho; 3) las contabilidades importadas de ERP10,
-- por el NIF. El teléfono, además, de Bitrix24 por el NIF; el correo, además, del cliente de GoCardless con el mismo nombre, si es
-- uno solo y no está enlazado a otra ficha. Un NIF que no vale solo casa si además el nombre es el mismo.
-- La dirección sale entera de una fila. Si la ficha ya tiene la calle, tiene que ser la misma (una palabra propia en común y ningún
-- número distinto). El NIF no se toca: uno mal escrito lo corrige una persona. Por SQL: ningún valor se escribe en este fichero.
--
-- destruye: insert y update sobre customer_fiscal (solo campos vacíos) e insert en conta_cliente_dato_cambio. Por eso pide
-- autorizo. Con su respaldo (conta_respaldo_fc4_ficha). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T2230_mit2px_fc4_huecos_qbo_erp10.down.sql
create table if not exists public.conta_respaldo_fc4_ficha (
  party_id    uuid primary key,
  company_id  uuid not null,
  habia_fila  boolean not null,
  tax_id_type text,
  lote        uuid not null,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_fc4_ficha is
  'FC4 · Las fichas de QBO a las que la 2230 rellenó algún hueco (el valor de cada dato está en conta_cliente_dato_cambio, por su lote): para la vuelta atrás.';
alter table public.conta_respaldo_fc4_ficha enable row level security;
revoke all on public.conta_respaldo_fc4_ficha from public, anon, authenticated;

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Julio (21/12, FC4)';
  v_lote  constant uuid := gen_random_uuid();
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'FC4 · 2230: la empresa de QBO no está en esta base (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_fc4_ficha) then
    raise exception 'FC4 · 2230: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  create temp table _fc4 on commit drop as
  with
  e as (select id, account_id from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4'),
  propios as (select lower(btrim(c.email)) correo from e join public.company c on c.account_id = e.account_id where c.id in (e.id, 'dc43e21d-2992-4eb3-a378-c867f86d6644') and c.email is not null),
  pob as materialized (  -- los clientes con facturación y algún hueco
    select e.id company_id, e.account_id, p.id party_id, public.party_nif(p.tax_id) nif, public._conta_nif_clase(p.tax_id) clase, coalesce(nullif(btrim(f.legal_name), ''), p.name) quien, p.name ficha_nombre,
           f.party_id is not null habia_fila, nullif(btrim(f.fiscal_street), '') calle, nullif(btrim(f.fiscal_postal_code), '') cp, nullif(btrim(f.fiscal_city), '') ciudad,
           nullif(btrim(f.fiscal_province), '') provincia, nullif(btrim(f.email), '') correo, nullif(btrim(f.phone), '') telefono, coalesce(f.country_code, 'ES') = 'ES' espana
      from e join public.party p on p.account_id = e.account_id and p.archived_at is null
      left join public.customer_fiscal f on f.party_id = p.id
     where num_nulls(nullif(btrim(f.fiscal_street), ''), nullif(btrim(f.fiscal_postal_code), ''), nullif(btrim(f.fiscal_city), ''), nullif(btrim(f.fiscal_province), ''), nullif(btrim(f.email), ''), nullif(btrim(f.phone), '')) > 0
       and (exists (select 1 from public.customer_invoice i where i.company_id = e.id and i.party_id = p.id and i.status = 'emitida')
         or exists (select 1 from public.conta_linea l where l.company_id = e.id and l.party_id = p.id and l.desde <= current_date and (l.hasta is null or l.hasta >= date_trunc('month', current_date))))
  ),
  ceg as materialized (  -- los clientes de la facturación de ERP10, con la fecha de su última factura
    select k.*, public.party_nif(k.nif) n, (select max(x.ejercicio::bigint * 100000000 + coalesce(x.fecha_cegid, 0) % 100000000) from public.conta_cegid_factura x where x.company_id = k.company_id and x.cliente = k.codigo) ultima
      from e join public.conta_cegid_cliente k on k.account_id = e.account_id
  ),
  nom as (  -- NIF mal escrito: el mismo nombre, uno solo en ERP10, y el NIF a dos letras como mucho
    select b.party_id, min(k.n) n from pob b join ceg k on public._conta_nombre_comparar(k.nombre_fiscal, b.quien) = 'igual' and k.n is not null where b.clase = '' and b.nif is not null
     group by b.party_id, b.nif having count(distinct k.n) = 1 and length(min(k.n)) = length(b.nif)
        and (select count(*) from generate_series(1, length(b.nif)) g where substr(b.nif, g, 1) <> substr(min(k.n), g, 1)) between 1 and 2
  ),
  crudo as materialized (
    select b.party_id, 1 prio, row_number() over (partition by b.party_id order by (k.company_id <> b.company_id), k.ultima desc nulls last, k.codigo desc) orden, 'ERP10 (mismo NIF)' fuente,
           k.direccion, btrim(k.codigo_postal) cp, k.poblacion, k.provincia, k.email, k.telefonos
      from pob b join ceg k on k.n = b.nif where b.clase <> '' or public._conta_nombre_comparar(k.nombre_fiscal, b.quien) = 'igual'
    union all
    select b.party_id, 2, row_number() over (partition by b.party_id order by (k.company_id <> b.company_id), k.ultima desc nulls last, k.codigo desc), 'ERP10 (mismo nombre y casi el mismo NIF)', k.direccion, btrim(k.codigo_postal), k.poblacion, k.provincia, k.email, k.telefonos
      from nom m join pob b on b.party_id = m.party_id join ceg k on k.n = m.n and public._conta_nombre_comparar(k.nombre_fiscal, b.quien) = 'igual'
    union all
    select b.party_id, 3, row_number() over (partition by b.party_id order by t.company_id, t.codigo), 'Contabilidades de ERP10 (mismo NIF)', t.direccion, btrim(t.codigo_postal), t.poblacion, t.provincia, null, t.telefono
      from pob b join public.conta_erp10_tercero_importado t on t.account_id = b.account_id and public.party_nif(t.nif) = b.nif where b.clase <> ''
    union all
    select b.party_id, 4, row_number() over (partition by b.party_id order by (f.tipo <> 'company'), f.externo_id), 'Bitrix24 (mismo NIF)', null, null, null, null, null, f.telefono
      from pob b join public.conta_crm_fuente f on f.account_id = b.account_id and public.party_nif(f.nif) = b.nif and f.nif_estado = 'valido' and f.borrado_externo_at is null where b.clase <> ''
    union all  -- el cliente de GoCardless con el mismo nombre: uno solo, sin otra ficha y sin otra ficha con ese nombre
    select x.party_id, 5, 1, 'GoCardless (mismo nombre)', null, null, null, null, x.correo, null
      from (select b.party_id, min(g.correo) correo from pob b join public.conta_gc_cliente g on g.company_id = b.company_id and (g.party_id is null or g.party_id = b.party_id) and public._conta_nombre_comparar(g.nombre, b.quien) = 'igual'
             where b.correo is null and not exists (select 1 from public.party q where q.account_id = b.account_id and q.id <> b.party_id and q.archived_at is null and public._conta_nombre_comparar(q.name, b.quien) = 'igual')
             group by b.party_id having count(*) = 1) x
  ),
  dirs as (  -- la dirección de cada fila, limpia (el código postal y la ciudad que vengan dentro de la calle, fuera)
    select c.party_id, c.prio, c.orden, c.fuente, btrim(regexp_replace(case when c.direccion ~ ('\m' || c.cp || '\M') then public.conta_direccion_partir(c.direccion, c.cp) ->> 'calle' else c.direccion end, '\s+', ' ', 'g'), ' ,;') calle,
           c.cp, btrim(regexp_replace(c.poblacion, '\s+', ' ', 'g')) ciudad
      from crudo c where c.prio <= 3 and c.cp ~ '^\d{5}$' and exists (select 1 from public.conta_provincia_cp z where z.prefijo = left(c.cp, 2))
  ),
  dir as (
    select distinct on (b.party_id) b.party_id, d.fuente, d.calle, d.cp, d.ciudad
      from pob b join dirs d on d.party_id = b.party_id
     where b.espana and (b.calle is null or b.cp is null or b.ciudad is null)
       and d.calle ~ '[[:alpha:]]{3}' and length(d.calle) between 5 and 200 and d.calle !~ '\m\d{5}\M' and length(d.ciudad) between 2 and 80 and d.ciudad ~ '^[[:alpha:]]'
       and regexp_replace(upper(public._conta_sin_tildes(d.calle)), '[^A-Z0-9]', '', 'g') <> regexp_replace(upper(public._conta_sin_tildes(d.ciudad)), '[^A-Z0-9]', '', 'g')
       and (b.cp is null or b.cp = d.cp) and (b.ciudad is null or regexp_replace(upper(public._conta_sin_tildes(b.ciudad)), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(public._conta_sin_tildes(d.ciudad)), '[^A-Z0-9]', '', 'g'))
       and (b.calle is null or (
         exists (select 1 from regexp_split_to_table(upper(public._conta_sin_tildes(b.calle)), '[^A-Z0-9]+') w join regexp_split_to_table(upper(public._conta_sin_tildes(d.calle)), '[^A-Z0-9]+') v on v = w
                  where length(w) >= 4 and w !~ '\d' and w not in ('CALLE', 'AVENIDA', 'AVDA', 'PLAZA', 'PASEO', 'CAMINO', 'CARRER', 'CARRETERA', 'RONDA', 'TRAVESIA', 'PISO', 'PUERTA', 'PLANTA', 'LOCAL', 'BAJO', 'ESCALERA', 'PORTAL', 'BLOQUE', 'NUMERO', 'SANTA', 'SANTO', 'MADRID'))
         and ((regexp_match(b.calle, '\d+'))[1] is null or (regexp_match(d.calle, '\d+'))[1] is null or (regexp_match(b.calle, '\d+'))[1]::numeric = (regexp_match(d.calle, '\d+'))[1]::numeric)))
     order by b.party_id, d.prio, d.orden
  ),
  plan0 as (
    select b.*, case when b.calle is null then d.calle end n_calle, case when b.cp is null then d.cp end n_cp, case when b.ciudad is null then d.ciudad end n_ciudad, d.fuente f_dir,
           c.v n_correo, c.f f_correo, t.v n_telefono, t.f f_telefono
      from pob b left join dir d on d.party_id = b.party_id
      left join lateral (select lower(btrim(r.email)) v, r.fuente f from crudo r where r.party_id = b.party_id and b.correo is null and public._conta_correo_ok(btrim(r.email)) and lower(btrim(r.email)) not in (select correo from propios) order by r.prio, r.orden limit 1) c on true
      left join lateral (select public._conta_telefono(x) v, r.fuente f from crudo r cross join lateral regexp_split_to_table(coalesce(r.telefonos, ''), '[,;/]|\s{2,}|\s-\s') x
                          where r.party_id = b.party_id and b.telefono is null and public._conta_telefono(x) is not null order by r.prio, r.orden, x limit 1) t on true
  ),
  plan as (
    select plan0.*, null::text n_nif, null::text f_nif, null::text n_nombre, null::text f_nombre, null::text n_tipo,
           case when provincia is null and espana and coalesce(cp, n_cp) ~ '^\d{5}$' then (select z.provincia from public.conta_provincia_cp z where z.prefijo = left(coalesce(cp, n_cp), 2)) end n_provincia
      from plan0
  )
  select * from plan where num_nonnulls(n_calle, n_cp, n_ciudad, n_provincia, n_correo, n_telefono) > 0;
  insert into public.conta_respaldo_fc4_ficha (party_id, company_id, habia_fila, tax_id_type, lote)
  select a.party_id, v_e, a.habia_fila, f.tax_id_type, v_lote from _fc4 a left join public.customer_fiscal f on f.party_id = a.party_id;

  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
  select a.account_id, v_e, a.party_id, d.campo, null, d.valor, d.fuente, 'La ficha no lo tenía y ERP10 sí (Julio, 21/12: «ni en ERP10, ni en Bitrix, ni en GoCardless»).', 'solo', v_lote, null, v_quien
    from _fc4 a cross join lateral (values
      ('nif', a.n_nif, a.f_nif), ('nombre', a.n_nombre, a.f_nombre), ('tipo', a.n_tipo, 'El NIF'), ('calle', a.n_calle, a.f_dir), ('cp', a.n_cp, a.f_dir), ('ciudad', a.n_ciudad, a.f_dir),
      ('provincia', a.n_provincia, 'El código postal'), ('correo', a.n_correo, a.f_correo), ('telefono', a.n_telefono, a.f_telefono)) d(campo, valor, fuente)
   where d.valor is not null;

  insert into public.customer_fiscal (party_id, account_id) select party_id, account_id from _fc4 where not habia_fila on conflict (party_id) do nothing;
  update public.customer_fiscal f
     set legal_name = coalesce(a.n_nombre, f.legal_name), entity_kind = coalesce(a.n_tipo, f.entity_kind), fiscal_street = coalesce(a.n_calle, f.fiscal_street),
         fiscal_postal_code = coalesce(a.n_cp, f.fiscal_postal_code), fiscal_city = coalesce(a.n_ciudad, f.fiscal_city), fiscal_province = coalesce(a.n_provincia, f.fiscal_province),
         email = coalesce(a.n_correo, f.email), phone = coalesce(a.n_telefono, f.phone),
         tax_id_type = case when a.n_nif is not null then coalesce(f.tax_id_type, 'nif_es') else f.tax_id_type end, updated_at = now()
    from _fc4 a where f.party_id = a.party_id;
  update public.party p set tax_id = a.n_nif, updated_at = now() from _fc4 a where p.id = a.party_id and a.n_nif is not null and p.tax_id is null;

  -- Lo apuntado es lo que hay en la ficha, dato a dato.
  select count(*) into v_n from public.conta_cliente_dato_cambio c where c.lote = v_lote and public._conta_cliente_dato_en_ficha(v_e, c.party_id, c.campo) is distinct from c.valor_nuevo;
  if v_n > 0 then raise exception 'FC4 · 2230: % datos apuntados no están en su ficha. No se toca nada.', v_n; end if;
end $$;
