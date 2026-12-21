-- supabase/migrations/20261221T2100_mit2px_fc1_fichas_facturacion_anny.sql
--
-- FC1 · DATOS de la autónoma (Julio, 21/12: «es muy importante que las fichas de clientes que tienen facturación estén
-- completas»). Solo su empresa (dc43e21d-…). QBO va en otra tanda.
--
-- Rellena los HUECOS de la ficha de cada cliente con una factura emitida o una cuota viva: NIF, nombre fiscal, tipo, calle,
-- código postal, ciudad, provincia, correo y teléfono. Nunca pisa un dato que ya está. De dónde sale cada uno:
--   1) la comparación de «Datos de los clientes» (_conta_clientes_datos, R23h), solo lo que allí «se arregla solo»: Bitrix24,
--      Cegid y GoCardless con las reglas que aprobó Julio el 30/11;
--   2) si no, lo que dice del cliente su última factura emitida (NIF, nombre y dirección);
--   3) la provincia, por el código postal; el tipo, por el NIF.
-- La dirección sale entera de UNA fuente y solo si queda completa; si la ficha ya tiene una parte, la fuente tiene que decir
-- lo mismo en esa parte (si no, serían dos direcciones mezcladas). Un NIF que ya tiene otra ficha no se pone.
-- Lo que no tiene fuente se queda vacío: hay que pedírselo al cliente. Por SQL: ningún valor se escribe en este fichero.
-- Cada dato queda apuntado en conta_cliente_dato_cambio (como «solo»: lo que elija una persona manda) con el mismo lote.
--
-- destruye: insert y update sobre customer_fiscal y party (solo campos vacíos) e insert en conta_cliente_dato_cambio. Por eso
-- pide autorizo. Con su respaldo (conta_respaldo_fc1_ficha). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261221T2100_mit2px_fc1_fichas_facturacion_anny.down.sql

create table if not exists public.conta_respaldo_fc1_ficha (
  party_id    uuid primary key,
  company_id  uuid not null,
  habia_fila  boolean not null,
  tax_id_type text,
  lote        uuid not null,
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_fc1_ficha is
  'FC1 · Las fichas de la autónoma a las que la 2100 rellenó algún hueco (el valor de cada dato está en conta_cliente_dato_cambio, por su lote): para la vuelta atrás.';
alter table public.conta_respaldo_fc1_ficha enable row level security;
revoke all on public.conta_respaldo_fc1_ficha from public, anon, authenticated;

do $$
declare
  v_e     constant uuid := 'dc43e21d-2992-4eb3-a378-c867f86d6644';
  v_quien constant text := 'Julio (21/12, FC1)';
  v_lote  constant uuid := gen_random_uuid();
  v_n int;
begin
  if not exists (select 1 from public.company where id = v_e) then
    raise notice 'FC1 · 2100: la empresa de la autónoma no está en esta base (staging): no hace nada.'; return;
  end if;
  if exists (select 1 from public.conta_respaldo_fc1_ficha) then
    raise exception 'FC1 · 2100: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.';
  end if;

  create temp table _fc1 on commit drop as
  with
  emp as (select c.id, c.account_id from public.company c where c.id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'),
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
  select * from plan
   where num_nonnulls(n_nif, n_nombre, n_tipo, n_calle, n_cp, n_ciudad, n_provincia, n_correo, n_telefono) > 0;

  -- Un NIF para dos fichas: no se sabe de cuál es.
  update _fc1 set n_nif = null where n_nif in (select n_nif from _fc1 where n_nif is not null group by 1 having count(*) > 1);
  delete from _fc1 where num_nonnulls(n_nif, n_nombre, n_tipo, n_calle, n_cp, n_ciudad, n_provincia, n_correo, n_telefono) = 0;

  insert into public.conta_respaldo_fc1_ficha (party_id, company_id, habia_fila, tax_id_type, lote)
  select a.party_id, v_e, a.habia_fila, f.tax_id_type, v_lote from _fc1 a left join public.customer_fiscal f on f.party_id = a.party_id;

  insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
  select a.account_id, v_e, a.party_id, d.campo, null, d.valor, d.fuente, 'La ficha no lo tenía (fichas con facturación completas, Julio 21/12).', 'solo', v_lote, null, v_quien
    from _fc1 a cross join lateral (values
      ('nif', a.n_nif, case when a.c_nif is not null then a.f_nif else 'Su última factura' end),
      ('nombre', a.n_nombre, case when a.c_nombre is not null then a.f_nombre else 'Su última factura' end),
      ('tipo', a.n_tipo, 'El NIF'),
      ('calle', a.n_calle, case when a.vale_c then a.f_calle else 'Su última factura' end),
      ('cp', a.n_cp, case when a.vale_c then coalesce(a.f_calle, 'Datos de los clientes') else 'Su última factura' end),
      ('ciudad', a.n_ciudad, case when a.vale_c then coalesce(a.f_calle, 'Datos de los clientes') else 'Su última factura' end),
      ('provincia', a.n_provincia, 'El código postal'),
      ('correo', a.n_correo, a.f_correo),
      ('telefono', a.n_telefono, a.f_telefono)) d(campo, valor, fuente)
   where d.valor is not null;

  insert into public.customer_fiscal (party_id, account_id) select party_id, account_id from _fc1 where not habia_fila on conflict (party_id) do nothing;
  update public.customer_fiscal f
     set legal_name = coalesce(a.n_nombre, f.legal_name), entity_kind = coalesce(a.n_tipo, f.entity_kind), fiscal_street = coalesce(a.n_calle, f.fiscal_street),
         fiscal_postal_code = coalesce(a.n_cp, f.fiscal_postal_code), fiscal_city = coalesce(a.n_ciudad, f.fiscal_city), fiscal_province = coalesce(a.n_provincia, f.fiscal_province),
         email = coalesce(a.n_correo, f.email), phone = coalesce(a.n_telefono, f.phone),
         tax_id_type = case when a.n_nif is not null then coalesce(f.tax_id_type, 'nif_es') else f.tax_id_type end, updated_at = now()
    from _fc1 a where f.party_id = a.party_id;
  update public.party p set tax_id = a.n_nif, updated_at = now() from _fc1 a where p.id = a.party_id and a.n_nif is not null and p.tax_id is null;

  -- Lo apuntado es lo que hay en la ficha, dato a dato.
  select count(*) into v_n from public.conta_cliente_dato_cambio c where c.lote = v_lote and public._conta_cliente_dato_en_ficha(v_e, c.party_id, c.campo) is distinct from c.valor_nuevo;
  if v_n > 0 then raise exception 'FC1 · 2100: % datos apuntados no están en su ficha. No se toca nada.', v_n; end if;
end $$;
