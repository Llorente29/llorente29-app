-- supabase/migrations/20261231T0020_ygm108_sub1_subvenciones.sql
--
-- SUB1 · SUBVENCIONES QUE SÍ PUEDE PEDIR CADA CLIENTE (Julio, 30/12). Las convocatorias que publica la Base de Datos Nacional de Subvenciones (BDNS), cruzadas
-- con cada cliente del despacho: qué es, dónde está y a qué se dedica. SOLO AÑADE. No se manda nada a nadie: solo se lee de una web pública y se enseña.
-- Va sobre SIM1 (20261231T0010): usa sus clientes y, para avisar de lo que impide pedirlas, su último simulacro.
--
--   1. conta_cyn_bdns: las convocatorias. Son de todos (catálogo público, sin cuenta): solo se leen. Las que no son para empresas, autónomos ni entidades
--      quedan «fuera» con su motivo y sin datos.
--   2. conta_cyn_bdns_desde / _indice / _toca / _apuntar: lo que usa la función conta-bdns, solo el servidor. Primero la lista del día y después el detalle.
--   3. conta_cyn_subv_*: la lista, los clientes de una, las de un cliente y lo que se decide. Lo que no se sabe de un cliente (su código postal, su
--      actividad) no lo quita de la lista: sale «por mirar» y dice qué falta.
--   4. El reloj, de madrugada: conta-cyn-bdns.
--
-- Nada en el camino del pedido. Se puede pasar dos veces.
-- Vuelta atrás: supabase/vuelta-atras/20261231T0020_ygm108_sub1_subvenciones.down.sql

create table if not exists public.conta_cyn_bdns (
  numero        text primary key check (numero ~ '^[0-9]{1,12}$'),
  titulo        text not null check (length(titulo) <= 2000),
  nivel1        text, nivel2 text, nivel3 text,
  recibida_el   date not null,
  estado        text not null default 'por_leer' check (estado in ('por_leer', 'util', 'fuera')),
  fuera_por     text,
  tipo          text,
  presupuesto   numeric(16,2),
  inicio        date, fin date, abierta boolean, texto_inicio text, texto_fin text,
  para          text[] not null default '{}' check (para <@ array['pyme', 'gran_empresa', 'entidad', 'persona']),
  regiones      text[] not null default '{}',
  regiones_nombre text[] not null default '{}',
  municipio     text,
  secciones     text[] not null default '{}',
  sectores_nombre text[] not null default '{}',
  finalidad     text, instrumentos text[] not null default '{}', bases_url text, sede_url text,
  leida_at      timestamptz, intento_at timestamptz, fallos integer not null default 0,
  creado_at     timestamptz not null default now()
);
comment on table public.conta_cyn_bdns is 'SUB1 · Las convocatorias de la Base de Datos Nacional de Subvenciones. Catálogo público, igual para todas las cuentas: solo se lee.';
create index if not exists conta_cyn_bdns_util_idx on public.conta_cyn_bdns (fin) where estado = 'util';
create index if not exists conta_cyn_bdns_leer_idx on public.conta_cyn_bdns (recibida_el desc) where estado = 'por_leer';
alter table public.conta_cyn_bdns enable row level security;
drop policy if exists conta_cyn_bdns_ver on public.conta_cyn_bdns;
create policy conta_cyn_bdns_ver on public.conta_cyn_bdns for select to authenticated using (true);
revoke all on public.conta_cyn_bdns from anon, authenticated;
grant select on public.conta_cyn_bdns to authenticated;
grant all on public.conta_cyn_bdns to service_role;

create table if not exists public.conta_cyn_subv_decision (
  id          uuid primary key default gen_random_uuid(),
  account_id  uuid not null references public.accounts(id) on delete cascade,
  numero      text not null references public.conta_cyn_bdns(numero) on delete cascade,
  party_id    uuid references public.party(id) on delete cascade,
  que         text not null check (que in ('interesa', 'apartada')),
  nota        text check (nota is null or length(nota) <= 500),
  por         uuid default auth.uid(),
  at          timestamptz not null default now(),
  constraint conta_cyn_subv_decision_una unique nulls not distinct (account_id, numero, party_id)
);
comment on table public.conta_cyn_subv_decision is 'SUB1 · Lo que el despacho decide de una convocatoria: para todos (sin cliente) o para uno. Solo se apunta.';
create index if not exists conta_cyn_subv_decision_numero_idx on public.conta_cyn_subv_decision (numero);
create index if not exists conta_cyn_subv_decision_party_idx on public.conta_cyn_subv_decision (party_id) where party_id is not null;
alter table public.conta_cyn_subv_decision enable row level security;
drop policy if exists conta_cyn_subv_decision_ver on public.conta_cyn_subv_decision;
create policy conta_cyn_subv_decision_ver on public.conta_cyn_subv_decision for select to authenticated using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_cyn_subv_decision from anon, authenticated;
grant select on public.conta_cyn_subv_decision to authenticated;
grant all on public.conta_cyn_subv_decision to service_role;

-- ── Lo que usa conta-bdns ────────────────────────────────────────────────────────────────────────────────────────────

-- Desde qué día se pide la lista: tres días antes de lo último que se tiene (se publican con retraso); la primera vez, los últimos 45.
create or replace function public.conta_cyn_bdns_desde() returns date
language sql stable security definer set search_path = public as $$
  select coalesce((select max(recibida_el) - 3 from public.conta_cyn_bdns), (now() at time zone 'Europe/Madrid')::date - 45)
$$;

create or replace function public.conta_cyn_bdns_indice(p_filas jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.conta_cyn_bdns (numero, titulo, nivel1, nivel2, nivel3, recibida_el)
  select distinct on (f ->> 'numero') f ->> 'numero', left(coalesce(nullif(btrim(f ->> 'titulo'), ''), 'Sin título'), 2000), f ->> 'nivel1', f ->> 'nivel2', f ->> 'nivel3', (f ->> 'recibida_el')::date
    from jsonb_array_elements(p_filas) f where f ->> 'numero' ~ '^[0-9]{1,12}$' and f ->> 'recibida_el' is not null
  on conflict (numero) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- De cuáles toca leer el detalle: las nuevas y, cada semana, las útiles que siguen vivas (cambian de plazo). Una que falla espera más cada vez.
create or replace function public.conta_cyn_bdns_toca(p_tope integer default 400) returns table (numero text)
language sql stable security definer set search_path = public as $$
  select b.numero from public.conta_cyn_bdns b
   where (b.intento_at is null or b.fallos = 0 or b.intento_at < now() - make_interval(hours => least(b.fallos, 7) * 20))
     and (b.estado = 'por_leer' or (b.estado = 'util' and b.leida_at < now() - interval '7 days'
          and coalesce(b.fin, b.recibida_el + 120) >= (now() at time zone 'Europe/Madrid')::date))
   order by (b.estado = 'por_leer') desc, b.recibida_el desc, b.numero desc limit greatest(1, least(p_tope, 2000))
$$;

create or replace function public.conta_cyn_bdns_apuntar(p_numero text, p_datos jsonb, p_fallo text default null) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_fallo is not null then
    update public.conta_cyn_bdns set fallos = fallos + 1, intento_at = now() where numero = p_numero;
    return found;
  end if;
  if p_datos ->> 'fuera_por' is not null then
    update public.conta_cyn_bdns set estado = 'fuera', fuera_por = left(p_datos ->> 'fuera_por', 200), leida_at = now(), intento_at = now(), fallos = 0 where numero = p_numero;
    return found;
  end if;
  update public.conta_cyn_bdns b set estado = 'util', fuera_por = null, leida_at = now(), intento_at = now(), fallos = 0,
    titulo = left(coalesce(nullif(btrim(p_datos ->> 'titulo'), ''), b.titulo), 2000), tipo = p_datos ->> 'tipo', presupuesto = (p_datos ->> 'presupuesto')::numeric,
    inicio = (p_datos ->> 'inicio')::date, fin = (p_datos ->> 'fin')::date, abierta = (p_datos ->> 'abierta')::boolean, texto_inicio = left(p_datos ->> 'texto_inicio', 500), texto_fin = left(p_datos ->> 'texto_fin', 500),
    para = array(select jsonb_array_elements_text(coalesce(p_datos -> 'para', '[]'))), regiones = array(select jsonb_array_elements_text(coalesce(p_datos -> 'regiones', '[]'))),
    regiones_nombre = array(select jsonb_array_elements_text(coalesce(p_datos -> 'regiones_nombre', '[]'))), municipio = nullif(btrim(p_datos ->> 'municipio'), ''),
    secciones = array(select jsonb_array_elements_text(coalesce(p_datos -> 'secciones', '[]'))), sectores_nombre = array(select jsonb_array_elements_text(coalesce(p_datos -> 'sectores_nombre', '[]'))),
    finalidad = p_datos ->> 'finalidad', instrumentos = array(select jsonb_array_elements_text(coalesce(p_datos -> 'instrumentos', '[]'))), bases_url = p_datos ->> 'bases_url', sede_url = p_datos ->> 'sede_url'
   where b.numero = p_numero;
  return found;
end $$;

-- ── El cruce ─────────────────────────────────────────────────────────────────────────────────────────────────────────

-- Los nombres de un municipio, para comparar: sin tildes, sin signos, con el artículo delante («Rozas de Madrid, Las» = «Las Rozas de Madrid») y cada
-- lengua por su lado («Alicante/Alacant»).
create or replace function public._conta_cyn_municipio_llano(p text) returns text[]
language sql immutable set search_path = public as $$
  select coalesce(array_agg(z.t) filter (where z.t <> ''), '{}') from regexp_split_to_table(coalesce(p, ''), '/') q(n)
   cross join lateral (select btrim(regexp_replace(regexp_replace(translate(lower(btrim(q.n)), 'áàäâéèëêíìïîóòöôúùüûñç', 'aaaaeeeeiiiioooouuuunc'), '^(.*), *(la|las|el|los|l''|a|o|as|os|les|els)$', '\2 \1'), '[^a-z0-9]+', ' ', 'g')) t) z
$$;

-- El código postal dice la provincia, y la provincia, sus códigos NUTS: todo el Estado, el grupo de comunidades, la comunidad y la provincia.
create or replace function public._conta_cyn_nuts(p_cp text) returns text[]
language sql immutable set search_path = public as $$
  select case when z.n is null then null else array['ES', left(z.n, 3), left(z.n, 4)] || case left(p_cp, 2)
           when '07' then array['ES530', 'ES531', 'ES532', 'ES533'] when '35' then array['ES704', 'ES705', 'ES708'] when '38' then array['ES703', 'ES706', 'ES707', 'ES709'] else array[z.n] end end
    from (select ('{"01":"ES211","02":"ES421","03":"ES521","04":"ES611","05":"ES411","06":"ES431","07":"ES530","08":"ES511","09":"ES412","10":"ES432","11":"ES612","12":"ES522","13":"ES422","14":"ES613","15":"ES111","16":"ES423","17":"ES512","18":"ES614","19":"ES424","20":"ES212","21":"ES615","22":"ES241","23":"ES616","24":"ES413","25":"ES513","26":"ES230","27":"ES112","28":"ES300","29":"ES617","30":"ES620","31":"ES220","32":"ES113","33":"ES120","34":"ES414","35":"ES705","36":"ES114","37":"ES415","38":"ES709","39":"ES130","40":"ES416","41":"ES618","42":"ES417","43":"ES514","44":"ES242","45":"ES425","46":"ES523","47":"ES418","48":"ES213","49":"ES419","50":"ES243","51":"ES630","52":"ES640"}'::jsonb) ->> left(p_cp, 2) n) z
   where p_cp ~ '^\d{5}$'
$$;

-- La letra de la sección de la CNAE 2025, que es la que guarda conta-bdns, a partir de las dos primeras cifras (valen igual con un código de la 2009). Una
-- letra suelta no vale: cambiaron de una a otra.
create or replace function public._conta_cyn_seccion(p_cnae text) returns text
language sql immutable set search_path = public as $$
  select case when p_cnae ~ '^\d\d' then (
    select case when d between 1 and 3 then 'A' when d between 5 and 9 then 'B' when d between 10 and 33 then 'C' when d = 35 then 'D' when d between 36 and 39 then 'E' when d between 41 and 43 then 'F'
                when d between 45 and 47 then 'G' when d between 49 and 53 then 'H' when d between 55 and 56 then 'I' when d between 58 and 60 then 'J' when d between 61 and 63 then 'K' when d between 64 and 66 then 'L'
                when d = 68 then 'M' when d between 69 and 75 then 'N' when d between 77 and 82 then 'O' when d = 84 then 'P' when d = 85 then 'Q' when d between 86 and 88 then 'R' when d between 90 and 93 then 'S'
                when d between 94 and 96 then 'T' when d between 97 and 98 then 'U' when d = 99 then 'V' end from (select left(p_cnae, 2)::int d) x) end
$$;

-- Si solo se sabe su epígrafe del IAE: las secciones de la CNAE en las que puede caer. Un epígrafe ancho da más de una: mejor que salga y se mire.
create or replace function public._conta_cyn_seccion_iae(p_iae text, p_clase text) returns text[]
language sql immutable set search_path = public as $$
  select case when z.d = '' then '{}'::text[]
    when z.clase = 'professional' then case when left(z.d, 2) = '76' then array['J', 'K'] when left(z.d, 2) = '82' then array['Q'] when left(z.d, 2) = '83' then array['R'] when left(z.d, 2) in ('86', '87') then array['S'] when left(z.d, 2) in ('88', '89') then array['T']
                                            when left(z.d, 1) = '0' then array['A'] when left(z.d, 2) in ('71', '72') then array['L', 'M', 'N'] else array['N'] end
    when z.clase = 'other' then array['S']
    else case when left(z.d, 1) = '0' or left(z.d, 2) = '91' then array['A'] when left(z.d, 1) = '1' then array['B', 'D', 'E'] when left(z.d, 1) in ('2', '3', '4') then array['C'] when left(z.d, 1) = '5' then array['F']
              when left(z.d, 2) in ('67', '68') then array['I'] when left(z.d, 2) = '69' then array['G', 'T'] when left(z.d, 1) = '6' then array['G'] when left(z.d, 2) = '76' then array['J', 'K'] when left(z.d, 2) = '75' then array['H', 'O'] when left(z.d, 1) = '7' then array['H']
              when left(z.d, 2) in ('81', '82') then array['L'] when left(z.d, 3) = '834' or left(z.d, 2) = '86' then array['M'] when left(z.d, 2) = '83' then array['L', 'M'] when left(z.d, 3) = '845' then array['J', 'K'] when left(z.d, 2) = '84' then array['N', 'O'] when left(z.d, 2) = '85' then array['O']
              when left(z.d, 2) = '92' then array['E', 'O'] when left(z.d, 2) = '93' then array['Q'] when left(z.d, 2) in ('94', '95') then array['R'] when left(z.d, 2) = '96' then array['J', 'K', 'S'] when left(z.d, 2) in ('97', '98', '99') then array['O', 'S', 'T'] else '{}'::text[] end end
    from (select regexp_replace(regexp_replace(coalesce(p_iae, ''), '^[123]_', ''), '\D', '', 'g') d,
                 case left(p_iae, 2) when '1_' then 'business' when '2_' then 'professional' when '3_' then 'other' else p_clase end clase) z
$$;

-- Cada cliente, como lo mira una convocatoria. clase: «negocio» (empresa o autónomo) o «entidad» (asociación, comunidad de propietarios…).
create or replace function public._conta_cyn_subv_perfiles(p_cuenta uuid) returns table (party_id uuid, nombre text, nif text, clase text, cp text, zonas text[], municipio text[], secciones text[])
language sql stable security definer set search_path = public as $$
  select x.party_id, x.nombre, x.nif, case when x.nif ~ '^[GHPQRS]' then 'entidad' else 'negocio' end, z.cp, public._conta_cyn_nuts(z.cp),
         public._conta_cyn_municipio_llano(z.ciudad),
         coalesce((select array_agg(distinct q.s) from public.company_activity v
            cross join lateral unnest(case when public._conta_cyn_seccion(v.cnae_code) is not null then array[public._conta_cyn_seccion(v.cnae_code)] else public._conta_cyn_seccion_iae(coalesce(v.iae_code, v.erp10_epigrafe), v.kind) end) q(s)
            where v.company_id = x.company_id and v.account_id = p_cuenta and (v.ended_on is null or v.ended_on >= (now() at time zone 'Europe/Madrid')::date)), '{}')
    from public._conta_cyn_prevenir_clientes(p_cuenta) x
    left join public.company co on co.id = x.company_id and co.account_id = p_cuenta
    left join public.customer_fiscal cf on cf.party_id = x.party_id and cf.account_id = p_cuenta
    cross join lateral (select case when co.fiscal_postal_code ~ '^\d{5}$' then co.fiscal_postal_code when cf.fiscal_postal_code ~ '^\d{5}$' then cf.fiscal_postal_code end cp,
                               case when co.fiscal_postal_code ~ '^\d{5}$' then co.fiscal_city else coalesce(cf.fiscal_city, co.fiscal_city) end ciudad) z
$$;

-- Las que aún se pueden pedir. Sin fecha de fin, cuentan 120 días desde que se publicaron.
create or replace function public._conta_cyn_bdns_vivas() returns table (numero text, situacion text)
language sql stable security definer set search_path = public as $$
  select b.numero, case when b.inicio > h.hoy then 'proxima' when b.fin is null then 'sin_fecha' else 'abierta' end
    from public.conta_cyn_bdns b cross join (select (now() at time zone 'Europe/Madrid')::date hoy) h
   where b.estado = 'util' and (b.fin >= h.hoy or (b.fin is null and (b.abierta or b.inicio > h.hoy or b.recibida_el >= h.hoy - 120)))
$$;

-- Cada convocatoria viva con cada cliente al que le puede servir. dudas: lo que no se sabe y hay que mirar.
create or replace function public._conta_cyn_subv_pares(p_cuenta uuid, p_numero text default null, p_party uuid default null) returns table (numero text, party_id uuid, dudas text[])
language sql stable security definer set search_path = public set jit = off as $$
  with c as materialized (select * from public._conta_cyn_subv_perfiles(p_cuenta) f where p_party is null or f.party_id = p_party),
  zonas as materialized (select c.party_id, z.zona from c cross join lateral unnest(coalesce(c.zonas, array['ES'])) z(zona)),
  v as materialized (select b.* from public.conta_cyn_bdns b join public._conta_cyn_bdns_vivas() k on k.numero = b.numero where p_numero is null or b.numero = p_numero),
  vz as materialized (select v.numero, r.zona from v cross join lateral unnest(case when cardinality(v.regiones) = 0 then array['ES'] else v.regiones end) r(zona)),
  -- Quien no tiene código postal también puede: se mira con todas y sale como duda.
  j as (select distinct vz.numero, z.party_id from vz join zonas z on z.zona = vz.zona
        union select v.numero, c.party_id from v cross join c where c.zonas is null)
  select v.numero, c.party_id, array_remove(array[
           case when cardinality(v.para) = 0 then 'para_quien' end,
           case when c.zonas is null and not 'ES' = any (v.regiones) then 'codigo_postal' when cardinality(v.regiones) = 0 then 'territorio' end,
           case when v.municipio is not null and cardinality(c.municipio) = 0 then 'municipio' end,
           case when cardinality(v.secciones) > 0 and cardinality(c.secciones) = 0 then 'actividad' end], null)
    from j join v on v.numero = j.numero join c on c.party_id = j.party_id
   where (cardinality(v.para) = 0 or (c.clase = 'negocio' and 'pyme' = any (v.para)) or (c.clase = 'entidad' and 'entidad' = any (v.para)))
     and (v.municipio is null or cardinality(c.municipio) = 0 or public._conta_cyn_municipio_llano(v.municipio) && c.municipio)
     and (cardinality(v.secciones) = 0 or cardinality(c.secciones) = 0 or v.secciones && c.secciones)
$$;

create or replace function public._conta_cyn_bdns_json(b public.conta_cyn_bdns, p_situacion text) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('numero', b.numero, 'titulo', b.titulo, 'organo', coalesce(b.nivel3, b.nivel2, b.nivel1), 'administracion', coalesce(b.nivel2, b.nivel1), 'situacion', p_situacion, 'recibida_el', b.recibida_el,
    'inicio', b.inicio, 'fin', b.fin, 'texto_inicio', b.texto_inicio, 'texto_fin', b.texto_fin, 'presupuesto', b.presupuesto, 'tipo', b.tipo, 'finalidad', b.finalidad, 'instrumentos', to_jsonb(b.instrumentos),
    'regiones', to_jsonb(b.regiones_nombre), 'sectores', to_jsonb(b.sectores_nombre), 'bases_url', b.bases_url, 'sede_url', b.sede_url)
$$;

create or replace function public.conta_cyn_subv_lista(p_cuenta uuid) returns jsonb
language plpgsql stable security definer set search_path = public set jit = off as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return (with g as materialized (select p.numero, count(*) filter (where cardinality(p.dudas) = 0) encajan, count(*) filter (where cardinality(p.dudas) > 0) mirar from public._conta_cyn_subv_pares(p_cuenta) p
                                    where not exists (select 1 from public.conta_cyn_subv_decision d where d.account_id = p_cuenta and d.numero = p.numero and d.party_id = p.party_id and d.que = 'apartada') group by p.numero),
    f as materialized (select * from public._conta_cyn_subv_perfiles(p_cuenta)), k as materialized (select * from public._conta_cyn_bdns_vivas())
    select jsonb_build_object(
      'leida_at', (select max(b.leida_at) from public.conta_cyn_bdns b), 'por_leer', (select count(*) from public.conta_cyn_bdns b where b.estado = 'por_leer'),
      'vivas', (select count(*) from k), 'clientes', (select count(*) from f),
      'sin_cp', coalesce((select jsonb_agg(jsonb_build_object('party_id', f.party_id, 'cliente', f.nombre) order by f.nombre) from f where f.zonas is null), '[]'),
      'sin_actividad', coalesce((select jsonb_agg(jsonb_build_object('party_id', f.party_id, 'cliente', f.nombre) order by f.nombre) from f where cardinality(f.secciones) = 0), '[]'),
      'filas', coalesce((select jsonb_agg(public._conta_cyn_bdns_json(b, k.situacion) || jsonb_build_object('encajan', g.encajan, 'mirar', g.mirar, 'decision', d.que, 'nota', d.nota,
                 'interesa_a', (select count(*) from public.conta_cyn_subv_decision i where i.account_id = p_cuenta and i.numero = b.numero and i.party_id is not null and i.que = 'interesa')) order by b.fin nulls last, b.numero)
          from g join public.conta_cyn_bdns b on b.numero = g.numero join k on k.numero = g.numero
          left join public.conta_cyn_subv_decision d on d.account_id = p_cuenta and d.numero = g.numero and d.party_id is null), '[]')));
end $$;

create or replace function public.conta_cyn_subv_clientes(p_cuenta uuid, p_numero text) returns jsonb
language plpgsql stable security definer set search_path = public set jit = off as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('party_id', f.party_id, 'cliente', f.nombre, 'nif', f.nif, 'dudas', to_jsonb(p.dudas), 'decision', d.que, 'nota', d.nota,
      -- Lo que impide pedirla: no estar al corriente (art. 13 de la Ley 38/2003).
      'avisos', to_jsonb(array_remove(array[
         case when (s.huecos #>> '{modelos,n}')::int > 0 then 'modelos' end,
         case when exists (select 1 from public.conta_cyn_notificacion n where n.account_id = p_cuenta and n.party_id = f.party_id and n.estado in ('sin_abrir', 'abierta') and n.tipo in ('providencia_apremio', 'embargo')) then 'deuda' end], null)))
      order by cardinality(p.dudas), f.nombre)
    from public._conta_cyn_subv_pares(p_cuenta, p_numero) p join public._conta_cyn_subv_perfiles(p_cuenta) f on f.party_id = p.party_id
    left join public.conta_cyn_simulacro s on s.party_id = p.party_id
    left join public.conta_cyn_subv_decision d on d.account_id = p_cuenta and d.numero = p_numero and d.party_id = p.party_id), '[]');
end $$;

create or replace function public.conta_cyn_subv_cliente(p_cuenta uuid, p_party uuid) returns jsonb
language plpgsql stable security definer set search_path = public set jit = off as $$
begin
  if not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(public._conta_cyn_bdns_json(b, k.situacion) || jsonb_build_object('dudas', to_jsonb(p.dudas), 'decision', coalesce(d.que, t.que), 'nota', d.nota) order by cardinality(p.dudas), b.fin nulls last, b.numero)
    from public._conta_cyn_subv_pares(p_cuenta, null, p_party) p join public.conta_cyn_bdns b on b.numero = p.numero join public._conta_cyn_bdns_vivas() k on k.numero = p.numero
    left join public.conta_cyn_subv_decision d on d.account_id = p_cuenta and d.numero = p.numero and d.party_id = p_party
    left join public.conta_cyn_subv_decision t on t.account_id = p_cuenta and t.numero = p.numero and t.party_id is null and t.que = 'apartada'), '[]');
end $$;

-- «Interesa» o «apartada», para un cliente o, sin él, para todo el despacho. Con p_que nulo, se quita. Solo se apunta: no se avisa a nadie.
create or replace function public.conta_cyn_subv_decidir(p_cuenta uuid, p_numero text, p_party uuid, p_que text, p_nota text default null) returns text
language plpgsql security definer set search_path = public as $$
declare v_cliente text;
begin
  if auth.uid() is null or not public.belongs_to_account(p_cuenta) then raise exception 'Ese despacho no es tuyo.' using errcode = '42501'; end if;
  if p_party is not null then
    select btrim(p.name) into v_cliente from public.party p where p.id = p_party and p.account_id = p_cuenta;
    if v_cliente is null then raise exception 'Ese cliente no es de tu despacho.' using errcode = '42501'; end if;
  end if;
  if p_que is null then
    delete from public.conta_cyn_subv_decision d where d.account_id = p_cuenta and d.numero = p_numero and d.party_id is not distinct from p_party;
    return 'Vuelve a estar como al principio.';
  end if;
  insert into public.conta_cyn_subv_decision (account_id, numero, party_id, que, nota, por, at) values (p_cuenta, p_numero, p_party, p_que, nullif(btrim(p_nota), ''), auth.uid(), now())
  on conflict on constraint conta_cyn_subv_decision_una do update set que = excluded.que, nota = excluded.nota, por = excluded.por, at = excluded.at;
  return case when p_que = 'interesa' then 'Apuntada: le interesa a ' || coalesce(v_cliente, 'tu despacho') || '. No se le ha avisado.'
              when v_cliente is null then 'Apartada para todos los clientes. Está en «Apartadas».' else 'Apartada para ' || v_cliente || '.' end;
end $$;

create or replace function public.conta_cyn_bdns_despertar() returns boolean
language plpgsql security definer set search_path = public as $$
declare v_secreto text;
begin
  if auth.uid() is not null then raise exception 'La lectura de las convocatorias la hace el servidor.' using errcode = '42501'; end if;
  -- Sin ningún despacho no hace falta leer nada.
  if not exists (select 1 from public.conta_despacho_empresa where party_id is not null) then return false; end if;
  select decrypted_secret into v_secreto from vault.decrypted_secrets where name = 'cron_secret';
  if v_secreto is null then raise exception 'Falta cron_secret en el Vault: no se puede despertar a conta-bdns.' using errcode = '55000'; end if;
  perform net.http_post(url := public._project_url() || '/functions/v1/conta-bdns',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secreto), body := '{}'::jsonb, timeout_milliseconds := 150000);
  return true;
end $$;

revoke all on function public.conta_cyn_bdns_desde(), public.conta_cyn_bdns_indice(jsonb), public.conta_cyn_bdns_toca(integer), public.conta_cyn_bdns_apuntar(text, jsonb, text), public.conta_cyn_bdns_despertar(),
  public._conta_cyn_municipio_llano(text), public._conta_cyn_nuts(text), public._conta_cyn_seccion(text), public._conta_cyn_seccion_iae(text, text), public._conta_cyn_subv_perfiles(uuid), public._conta_cyn_bdns_vivas(), public._conta_cyn_subv_pares(uuid, text, uuid),
  public._conta_cyn_bdns_json(public.conta_cyn_bdns, text) from public, anon, authenticated;
grant execute on function public.conta_cyn_bdns_desde(), public.conta_cyn_bdns_indice(jsonb), public.conta_cyn_bdns_toca(integer), public.conta_cyn_bdns_apuntar(text, jsonb, text), public.conta_cyn_bdns_despertar(),
  public._conta_cyn_municipio_llano(text), public._conta_cyn_nuts(text), public._conta_cyn_seccion(text), public._conta_cyn_seccion_iae(text, text), public._conta_cyn_subv_perfiles(uuid), public._conta_cyn_bdns_vivas(), public._conta_cyn_subv_pares(uuid, text, uuid),
  public._conta_cyn_bdns_json(public.conta_cyn_bdns, text) to service_role;
revoke all on function public.conta_cyn_subv_lista(uuid), public.conta_cyn_subv_clientes(uuid, text), public.conta_cyn_subv_cliente(uuid, uuid), public.conta_cyn_subv_decidir(uuid, text, uuid, text, text) from public, anon;
grant execute on function public.conta_cyn_subv_lista(uuid), public.conta_cyn_subv_clientes(uuid, text), public.conta_cyn_subv_cliente(uuid, uuid), public.conta_cyn_subv_decidir(uuid, text, uuid, text, text) to authenticated;

-- Cada 5 minutos de 03:00 a 03:55 UTC, después del simulacro: cada pasada sigue por donde quedó la anterior.
do $$ begin
  if to_regclass('cron.job') is not null and to_regclass('vault.secrets') is not null then
    if exists (select 1 from vault.secrets where name = 'cron_secret') then
      if exists (select 1 from cron.job where jobname = 'conta-cyn-bdns') then perform cron.unschedule('conta-cyn-bdns'); end if;
      perform cron.schedule('conta-cyn-bdns', '*/5 3 * * *', $cron$select public.conta_cyn_bdns_despertar()$cron$);
    else raise notice 'SUB1: falta cron_secret en el Vault. No se crea el cron.';
    end if;
  end if;
end $$;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
