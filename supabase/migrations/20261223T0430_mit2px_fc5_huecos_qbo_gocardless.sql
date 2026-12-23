-- supabase/migrations/20261223T0430_mit2px_fc5_huecos_qbo_gocardless.sql
--
-- FC5 · DATOS de QBO (Julio, 21/12: «¿no hay nada? ¿ni en ERP10 facturación, ni en Bitrix, ni en GoCardless?»; 23/12, «fusiona»
-- la lectura que trae estos datos, #1515). Rellena los HUECOS que la 2230 (FC4) dejó en las fichas de QBO con una factura emitida o
-- una cuota viva, con lo que GoCardless tiene de cada cliente (conta_gc_cliente_datos): dirección, provincia, correo y teléfono.
-- Nunca pisa un dato. De quién es cada uno, por orden: 1) el cliente enlazado a la ficha; 2) el mismo NIF; 3) el mismo nombre, si
-- es un solo cliente de GoCardless de QBO, sin otra ficha, y una sola ficha con ese nombre. Una dirección, un teléfono o un correo
-- que se repite en tres clientes o más no se usa. La dirección sale entera de un cliente y, si la ficha ya tiene la calle, tiene
-- que ser la misma. El NIF no se toca. Por SQL: ningún valor se escribe en este fichero.
--
-- destruye: insert y update sobre customer_fiscal (solo campos vacíos) e insert en conta_cliente_dato_cambio. Por eso pide
-- autorizo. Con su respaldo (conta_respaldo_fc5_ficha). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T0430_mit2px_fc5_huecos_qbo_gocardless.down.sql
create table if not exists public.conta_respaldo_fc5_ficha (
  party_id    uuid primary key,
  company_id  uuid not null,
  habia_fila  boolean not null,
  tax_id_type text,
  lote        uuid not null,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_fc5_ficha is
  'FC5 · Las fichas de QBO a las que la 0430 rellenó algún hueco (el valor de cada dato está en conta_cliente_dato_cambio, por su lote): para la vuelta atrás.';
alter table public.conta_respaldo_fc5_ficha enable row level security;
revoke all on public.conta_respaldo_fc5_ficha from public, anon, authenticated;

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Julio (23/12, FC5)';
  v_lote  constant uuid := gen_random_uuid();
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'FC5 · 0430: la empresa de QBO no está en esta base (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_fc5_ficha) then
    raise exception 'FC5 · 0430: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  create temp table _fc5 on commit drop as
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
  gc as materialized (  -- cada cliente de GoCardless con su dirección y su teléfono; lo que se repite en tres o más no es de ninguno (sería el del despacho)
    select g.company_id, g.gc_id, g.party_id ficha, public.party_nif(g.nif) n, g.nombre, g.correo, d.calle, btrim(d.cp) cp, d.ciudad, d.provincia, d.pais, public._conta_telefono(d.telefono) tel,
           count(*) over (partition by upper(d.calle), d.cp) veces_dir, count(*) over (partition by public._conta_telefono(d.telefono)) veces_tel, count(*) over (partition by lower(g.correo)) veces_correo
      from e join public.conta_gc_cliente g on g.account_id = e.account_id left join public.conta_gc_cliente_datos d on d.company_id = g.company_id and d.gc_id = g.gc_id
  ),
  nom as (  -- el mismo nombre: un solo cliente de GoCardless de QBO, sin otra ficha, y una sola ficha con ese nombre
    select b.party_id, min(g.gc_id) gc_id from pob b join gc g on g.company_id = b.company_id and public._conta_nombre_comparar(g.nombre, b.quien) = 'igual'
     group by b.party_id, b.account_id, b.quien having count(*) = 1 and bool_and(g.ficha is null or g.ficha = b.party_id)
        and not exists (select 1 from public.party q where q.account_id = b.account_id and q.id <> b.party_id and q.archived_at is null and public._conta_nombre_comparar(q.name, b.quien) = 'igual')
  ),
  crudo as materialized (
    select x.party_id, x.prio, row_number() over (partition by x.party_id, x.prio order by x.otra, x.gc_id) orden, x.fuente, x.direccion, x.cp, x.poblacion, x.provincia, x.email, x.telefonos from (
      select b.party_id, case when g.ficha = b.party_id or k.party_id is not null then 1 when g.n = b.nif and b.clase <> '' then 2 else 3 end prio, g.company_id <> b.company_id otra, g.gc_id,
             case when g.ficha = b.party_id or k.party_id is not null then 'GoCardless (su cliente enlazado)' when g.n = b.nif and b.clase <> '' then 'GoCardless (mismo NIF)' else 'GoCardless (mismo nombre)' end fuente,
             case when g.veces_dir < 3 and coalesce(g.pais, 'ES') = 'ES' then g.calle end direccion, g.cp, g.ciudad poblacion, g.provincia, case when g.veces_correo < 3 then g.correo end email, case when g.veces_tel < 3 then g.tel end telefonos
        from pob b join gc g on true
        left join public.conta_cobro_cliente k on k.company_id = g.company_id and k.party_id = b.party_id and k.gc_cliente_id = g.gc_id
        left join nom m on m.party_id = b.party_id and m.gc_id = g.gc_id and g.company_id = b.company_id
       where g.ficha = b.party_id or k.party_id is not null or (g.n = b.nif and b.clase <> '') or m.party_id is not null) x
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
  insert into public.conta_respaldo_fc5_ficha (party_id, company_id, habia_fila, tax_id_type, lote)
  select a.party_id, v_e, a.habia_fila, f.tax_id_type, v_lote from _fc5 a left join public.customer_fiscal f on f.party_id = a.party_id;

  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
  select a.account_id, v_e, a.party_id, d.campo, null, d.valor, d.fuente, 'La ficha no lo tenía y GoCardless sí (Julio, 21/12: «ni en ERP10, ni en Bitrix, ni en GoCardless»).', 'solo', v_lote, null, v_quien
    from _fc5 a cross join lateral (values
      ('nif', a.n_nif, a.f_nif), ('nombre', a.n_nombre, a.f_nombre), ('tipo', a.n_tipo, 'El NIF'), ('calle', a.n_calle, a.f_dir), ('cp', a.n_cp, a.f_dir), ('ciudad', a.n_ciudad, a.f_dir),
      ('provincia', a.n_provincia, 'El código postal'), ('correo', a.n_correo, a.f_correo), ('telefono', a.n_telefono, a.f_telefono)) d(campo, valor, fuente)
   where d.valor is not null;

  insert into public.customer_fiscal (party_id, account_id) select party_id, account_id from _fc5 where not habia_fila on conflict (party_id) do nothing;
  update public.customer_fiscal f
     set legal_name = coalesce(a.n_nombre, f.legal_name), entity_kind = coalesce(a.n_tipo, f.entity_kind), fiscal_street = coalesce(a.n_calle, f.fiscal_street),
         fiscal_postal_code = coalesce(a.n_cp, f.fiscal_postal_code), fiscal_city = coalesce(a.n_ciudad, f.fiscal_city), fiscal_province = coalesce(a.n_provincia, f.fiscal_province),
         email = coalesce(a.n_correo, f.email), phone = coalesce(a.n_telefono, f.phone),
         tax_id_type = case when a.n_nif is not null then coalesce(f.tax_id_type, 'nif_es') else f.tax_id_type end, updated_at = now()
    from _fc5 a where f.party_id = a.party_id;
  update public.party p set tax_id = a.n_nif, updated_at = now() from _fc5 a where p.id = a.party_id and a.n_nif is not null and p.tax_id is null;

  -- Lo apuntado es lo que hay en la ficha, dato a dato.
  select count(*) into v_n from public.conta_cliente_dato_cambio c where c.lote = v_lote and public._conta_cliente_dato_en_ficha(v_e, c.party_id, c.campo) is distinct from c.valor_nuevo;
  if v_n > 0 then raise exception 'FC5 · 0430: % datos apuntados no están en su ficha. No se toca nada.', v_n; end if;
end $$;
