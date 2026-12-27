-- NOM1c · LABORAL · los convenios con versiones, categorías, pagas y reglas.
-- cambia: public._nom_personas(uuid,uuid,integer,integer,uuid[]) · prueba: supabase/staging/sql/20261227_ktfpzm_nom1c_prueba.sql
-- cambia: public._nom_motor() · prueba: supabase/staging/sql/20261227_ktfpzm_nom1c_prueba.sql
-- cambia: public.lab_ficha(uuid) · prueba: supabase/staging/sql/20261227_ktfpzm_nom1c_prueba.sql
-- cambia: public.lab_ficha_guardar(uuid,jsonb) · prueba: supabase/staging/sql/20261227_ktfpzm_nom1c_prueba.sql
-- cambia: public.lab_poner_categoria(uuid,text,text) · prueba: supabase/staging/sql/20261227_ktfpzm_nom1c_prueba.sql
-- cambia: public.lab_alta_guardar(jsonb) · prueba: supabase/staging/sql/20261227_ktfpzm_nom1c_prueba.sql
-- cambia: public.lab_convenio · prueba: supabase/staging/sql/20261227_ktfpzm_nom1c_prueba.sql
-- cambia: public.lab_convenio_tabla · prueba: supabase/staging/sql/20261227_ktfpzm_nom1c_prueba.sql
--
--   · lab_convenio y lab_convenio_tabla se quedan como están: son lo que trajo Cegid, tal cual. Lo que manda es la versión, que dice desde cuándo vale. Lo de Cegid
--     entra solo en la suya, con la fecha de revisión de su fichero, y si Cegid trae otra fecha nace otra versión: la de antes ya no se pisa.
--   · Una versión sin cuenta es de la biblioteca común: lo leído en el boletín oficial, con su artículo y su página. Nadie cobra por ella hasta que un despacho la copia y la activa.
--   · Solo cuenta lo vigente. Un borrador no llega al cálculo, a la ficha ni a las listas.
--   · Las tres funciones de la ficha leen la vista lab_convenio_vigente en vez de lab_convenio_tabla, y el alta, las horas al día de la versión de esa fecha: con lo que hay hoy devuelven lo mismo.
--   · El convenio de una persona es el suyo; si no lo dice, el de su centro o el de su empresa (_lab_convenio_de).
--   · El cálculo busca en la tabla lo que le toca a quien no tiene sueldo pactado (_shared/nomina/convenio.ts, versión nom1c-1).
-- Vuelta atrás: supabase/vuelta-atras/20261227T2200_ktfpzm_nom1c_convenios.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_retencion_confirmada') is null then raise exception 'NOM1c necesita antes NOM2d (20261227T2100_38ltz1).'; end if;
  if to_regclass('public.lab_empresa') is null or to_regclass('public.lab_centro') is null then raise exception 'NOM1c necesita antes los datos laborales de la empresa (20261227T2100_vkcv5y).'; end if;
end $$;

select public._respaldar_funcion('public._nom_personas(uuid,uuid,integer,integer,uuid[])', '20261227T2200');
select public._respaldar_funcion('public._nom_motor()', '20261227T2200');
select public._respaldar_funcion('public.lab_ficha(uuid)', '20261227T2200');
select public._respaldar_funcion('public.lab_ficha_guardar(uuid,jsonb)', '20261227T2200');
select public._respaldar_funcion('public.lab_poner_categoria(uuid,text,text)', '20261227T2200');
select public._respaldar_funcion('public.lab_alta_guardar(jsonb)', '20261227T2200');

-- ═════════════════════════ 1 · Las tablas ═════════════════════════
create table if not exists public.lab_convenio_version (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid references public.accounts(id) on delete cascade,
  convenio_codigo text not null check (btrim(convenio_codigo) <> ''),
  codigo_oficial  text,
  nombre          text not null,
  desde           date not null,
  -- Cegid no decía desde cuándo vale y se ha supuesto: con ella no se calcula ninguna nómina.
  desde_supuesto  boolean not null default false,
  hasta           date check (hasta >= desde),
  estado          text not null default 'borrador' check (estado in ('borrador', 'vigente', 'sustituida')),
  origen          text not null check (origen in ('cegid', 'boletin', 'mano')),
  boletin         text,
  publicado       date,
  enlace          text check (enlace ~ '^https://'),
  padre           uuid references public.lab_convenio_version(id) on delete set null,
  sustituida_por  uuid references public.lab_convenio_version(id) on delete set null,
  nota            text,
  dudas           text[] not null default '{}',
  creado_por      uuid,
  creado_at       timestamptz not null default now(),
  revisado_por    uuid,
  revisado_at     timestamptz,
  -- La biblioteca se copia; no se activa.
  check (account_id is not null or estado = 'borrador')
);
create unique index if not exists lab_convenio_version_vigente on public.lab_convenio_version (account_id, convenio_codigo, desde) where estado = 'vigente';
create unique index if not exists lab_convenio_version_borrador on public.lab_convenio_version (account_id, convenio_codigo, desde) nulls not distinct where estado = 'borrador';
create index if not exists lab_convenio_version_padre on public.lab_convenio_version (padre) where padre is not null;
create index if not exists lab_convenio_version_por on public.lab_convenio_version (sustituida_por) where sustituida_por is not null;
comment on table public.lab_convenio_version is 'NOM1c (27/12/2026). Un convenio desde una fecha. Un día rige la vigente que empezó la última, si no ha acabado. Sin cuenta: la biblioteca común, leída del boletín.';

create table if not exists public.lab_convenio_importe (
  version_id       uuid not null references public.lab_convenio_version(id) on delete cascade,
  categoria        text not null check (btrim(categoria) <> ''),
  categoria_nombre text,
  grupo_profesional text,
  grupo_cotizacion int check (grupo_cotizacion between 1 and 11),
  concepto_codigo  text not null check (btrim(concepto_codigo) <> ''),
  concepto_nombre  text,
  importe          numeric,
  unidad           text not null default 'mes' check (unidad in ('mes', 'dia', 'hora', 'anio', 'paga', 'unidad')),
  cada_mes         boolean not null default true,
  meses            int not null default 12 check (meses between 1 and 12),
  modo_pago        text,
  pagina           text,
  duda             text,
  primary key (version_id, categoria, concepto_codigo),
  check (not cada_mes or unidad <> 'unidad')
);
comment on table public.lab_convenio_importe is 'NOM1c (27/12/2026). Lo que dice la tabla para una categoría («*»: para todas), a jornada completa. cada_mes: lo cobra siempre; lo demás (dietas, hora extra) solo si pasa. meses: cuántos al año.';

create table if not exists public.lab_convenio_paga (
  version_id    uuid not null references public.lab_convenio_version(id) on delete cascade,
  orden         int not null,
  nombre        text not null,
  devengo_desde text check (devengo_desde ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  devengo_hasta text check (devengo_hasta ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  dia_pago      text check (dia_pago ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$'),
  conceptos     text[],
  dias          int not null default 30 check (dias between 1 and 90),
  prorratea     boolean,
  pagina        text,
  duda          text,
  primary key (version_id, orden)
);
comment on table public.lab_convenio_paga is 'NOM1c (27/12/2026). Las pagas extra. Las fechas, mes-día. conceptos nulo: los que dicen que entran en las pagas. prorratea nulo: el convenio no lo dice.';

create table if not exists public.lab_convenio_regla (
  version_id uuid not null references public.lab_convenio_version(id) on delete cascade,
  clave      text not null check (clave in ('jornada', 'antiguedad', 'complemento_it', 'vacaciones', 'prueba', 'preaviso', 'hora_extra', 'nocturnidad', 'festivo', 'actualizacion', 'absorcion')),
  valor      jsonb not null default '{}' check (jsonb_typeof(valor) = 'object'),
  articulo   text,
  pagina     text,
  texto      text,
  duda       text,
  primary key (version_id, clave)
);
comment on table public.lab_convenio_regla is 'NOM1c (27/12/2026). Lo demás que dice el convenio. jornada {horas_anio, horas_dia, horas_semana}; antiguedad {tipo: no|veces|porcentaje, tramos: [{anios, valor}], cuenta: dia|mes|mes_siguiente|null}. Hoy el cálculo lee esas dos.';

alter table public.lab_convenio_version enable row level security;
alter table public.lab_convenio_importe enable row level security;
alter table public.lab_convenio_paga enable row level security;
alter table public.lab_convenio_regla enable row level security;
revoke all on public.lab_convenio_version, public.lab_convenio_importe, public.lab_convenio_paga, public.lab_convenio_regla from anon, authenticated;
grant select on public.lab_convenio_version, public.lab_convenio_importe, public.lab_convenio_paga, public.lab_convenio_regla to authenticated;
grant select, insert, update, delete on public.lab_convenio_version, public.lab_convenio_importe, public.lab_convenio_paga, public.lab_convenio_regla to service_role;
drop policy if exists lab_convenio_version_read on public.lab_convenio_version;
create policy lab_convenio_version_read on public.lab_convenio_version for select to authenticated
  using (public.current_user_ve_laboral(coalesce(account_id, public._cuenta_activa())) or public._lab_en_cuenta(coalesce(account_id, public._cuenta_activa()), 1));
-- La biblioteca, quien ve Laboral en la cuenta que tiene abierta. Lo de dentro, quien ve la versión.
drop policy if exists lab_convenio_importe_read on public.lab_convenio_importe;
create policy lab_convenio_importe_read on public.lab_convenio_importe for select to authenticated using (version_id in (select v.id from public.lab_convenio_version v));
drop policy if exists lab_convenio_paga_read on public.lab_convenio_paga;
create policy lab_convenio_paga_read on public.lab_convenio_paga for select to authenticated using (version_id in (select v.id from public.lab_convenio_version v));
drop policy if exists lab_convenio_regla_read on public.lab_convenio_regla;
create policy lab_convenio_regla_read on public.lab_convenio_regla for select to authenticated using (version_id in (select v.id from public.lab_convenio_version v));

-- ═════════════════════════ 2 · Qué rige ═════════════════════════
-- El convenio de una persona: el de su contrato; si no lo dice, el de su centro (si es de su empresa), y si no, el de su empresa.
create or replace function public._lab_convenio_de(p_account uuid, p_company uuid, p_centro uuid, p_suyo text) returns text
language sql stable set search_path = public as $$
  select coalesce(nullif(btrim(p_suyo), ''),
    (select nullif(btrim(c.convenio_codigo), '') from public.lab_centro c join public.locations l on l.id = c.location_id
      where c.location_id = p_centro and c.company_id = p_company and l.company_id = p_company and l.account_id = p_account),
    (select nullif(btrim(e.convenio_codigo), '') from public.lab_empresa e join public.company x on x.id = e.company_id where e.company_id = p_company and x.account_id = p_account))
$$;

create or replace function public._lab_convenio_version_en(p_account uuid, p_codigo text, p_fecha date) returns uuid
language sql stable set search_path = public as $$
  select x.id from (select v.id, v.hasta from public.lab_convenio_version v
                     where v.account_id = p_account and v.convenio_codigo = p_codigo and v.estado = 'vigente' and v.desde <= p_fecha order by v.desde desc limit 1) x
   where x.hasta is null or x.hasta >= p_fecha
$$;

-- Las horas al día de la jornada completa ese día: las de la versión que rige o, si no lo dice ninguna, las que trajo Cegid.
create or replace function public._lab_convenio_horas_dia(p_account uuid, p_codigo text, p_fecha date) returns numeric
language sql stable set search_path = public as $$
  select coalesce((select (r.valor ->> 'horas_dia')::numeric from public.lab_convenio_regla r where r.version_id = public._lab_convenio_version_en(p_account, p_codigo, p_fecha) and r.clave = 'jornada'),
                  (select max(c.horas_dia) from public.lab_convenio c where c.account_id = p_account and c.codigo = p_codigo))
$$;

-- Los importes de una versión, categoría a categoría: lo que vale para todas, en cada una, salvo que ella diga otra cosa.
create or replace function public._lab_convenio_filas(p_version uuid) returns setof public.lab_convenio_importe
language sql stable set search_path = public as $$
  select i.* from public.lab_convenio_importe i where i.version_id = p_version and i.categoria <> '*'
  union all
  select i.version_id, c.categoria, c.categoria_nombre, c.grupo_profesional, c.grupo_cotizacion, i.concepto_codigo, i.concepto_nombre, i.importe, i.unidad, i.cada_mes, i.meses, i.modo_pago, i.pagina, i.duda
    from public.lab_convenio_importe i
    cross join (select x.categoria, min(x.categoria_nombre) as categoria_nombre, min(x.grupo_profesional) as grupo_profesional, min(x.grupo_cotizacion) as grupo_cotizacion
                  from public.lab_convenio_importe x where x.version_id = p_version and x.categoria <> '*' group by x.categoria) c
   where i.version_id = p_version and i.categoria = '*'
     and not exists (select 1 from public.lab_convenio_importe y where y.version_id = p_version and y.categoria = c.categoria and y.concepto_codigo = i.concepto_codigo)
$$;

-- Lo que el cálculo necesita de un convenio y una categoría entre dos fechas (_shared/nomina/convenio.ts): cada versión que rige algún día, con el día en que deja de hacerlo.
create or replace function public._lab_convenio_tablas(p_account uuid, p_codigo text, p_categoria text, p_desde date, p_hasta date) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('codigo', v.convenio_codigo, 'categoria', p_categoria, 'desde', v.desde, 'hasta', v.fin, 'origen', v.origen, 'desde_supuesto', v.desde_supuesto,
      'grupo', (select min(f.grupo_cotizacion) from public.lab_convenio_importe f where f.version_id = v.id and f.categoria = p_categoria),
      'importes', (select coalesce(jsonb_agg(jsonb_build_object('concepto', f.concepto_codigo, 'nombre', f.concepto_nombre, 'importe', f.importe::text, 'unidad', f.unidad, 'meses', f.meses) order by f.concepto_codigo), '[]')
                     from public._lab_convenio_filas(v.id) f where f.categoria = p_categoria and f.cada_mes),
      'pagas', (select coalesce(jsonb_agg(jsonb_build_object('nombre', p.nombre, 'conceptos', p.conceptos, 'dias', p.dias, 'prorratea', p.prorratea) order by p.orden), '[]') from public.lab_convenio_paga p where p.version_id = v.id),
      'antiguedad', (select jsonb_build_object('tipo', r.valor -> 'tipo', 'tramos', coalesce(r.valor -> 'tramos', '[]'), 'cuenta', r.valor -> 'cuenta') from public.lab_convenio_regla r where r.version_id = v.id and r.clave = 'antiguedad')
    ) order by v.desde), '[]')
    from (select x.*, least(x.hasta, lead(x.desde) over (order by x.desde) - 1) as fin
            from public.lab_convenio_version x where x.account_id = p_account and x.convenio_codigo = p_codigo and x.estado = 'vigente') v
   where v.desde <= p_hasta and (v.fin is null or v.fin >= p_desde)
$$;

-- Lo de hoy, con la forma de lab_convenio_tabla, para las listas y la ficha. Al mes: lo que va por días, treinta; lo que va por año, entre sus pagas. Si la tabla ya acabó, las
-- categorías siguen saliendo, sin importe.
create or replace view public.lab_convenio_vigente with (security_invoker = true) as
  with hoy as (
    select distinct on (v.account_id, v.convenio_codigo) v.id, v.account_id, v.convenio_codigo, v.hasta < (now() at time zone 'Europe/Madrid')::date as acabada
      from public.lab_convenio_version v where v.account_id is not null and v.estado = 'vigente' and v.desde <= (now() at time zone 'Europe/Madrid')::date
     order by v.account_id, v.convenio_codigo, v.desde desc
  ), filas as (
    select h.account_id, h.convenio_codigo, h.acabada, i.* from hoy h join public.lab_convenio_importe i on i.version_id = h.id where i.categoria <> '*' and i.cada_mes
    union all
    select h.account_id, h.convenio_codigo, h.acabada, i.version_id, c.categoria, c.categoria_nombre, c.grupo_profesional, c.grupo_cotizacion, i.concepto_codigo, i.concepto_nombre, i.importe, i.unidad, i.cada_mes,
           i.meses, i.modo_pago, i.pagina, i.duda
      from hoy h join public.lab_convenio_importe i on i.version_id = h.id and i.categoria = '*' and i.cada_mes
      join (select x.version_id, x.categoria, min(x.categoria_nombre) as categoria_nombre, min(x.grupo_profesional) as grupo_profesional, min(x.grupo_cotizacion) as grupo_cotizacion
              from public.lab_convenio_importe x where x.categoria <> '*' group by x.version_id, x.categoria) c on c.version_id = h.id
     where not exists (select 1 from public.lab_convenio_importe y where y.version_id = h.id and y.categoria = c.categoria and y.concepto_codigo = i.concepto_codigo)
  )
  select f.account_id, f.convenio_codigo, f.categoria, f.categoria_nombre, f.concepto_codigo, f.concepto_nombre, f.grupo_cotizacion,
         case when f.acabada then null
              when f.unidad = 'dia' then round(f.importe * 30, 2)
              when f.unidad = 'anio' then round(f.importe / (12 + (select coalesce(sum(p.dias), 0) / 30.0 from public.lab_convenio_paga p where p.version_id = f.version_id)), 2)
              when f.unidad = 'hora' then null
              else f.importe end as importe,
         coalesce(f.modo_pago, case f.unidad when 'paga' then 'Paga' end) as modo_pago, f.version_id
    from filas f;
comment on view public.lab_convenio_vigente is 'NOM1c (27/12/2026). Lo que rige hoy de cada convenio del despacho, al mes y a jornada completa.';
revoke all on public.lab_convenio_vigente from anon, authenticated;
grant select on public.lab_convenio_vigente to authenticated, service_role;

-- ═════════════════════════ 3 · Lo de Cegid, en su versión ═════════════════════════
create or replace function public._lab_convenio_fecha(p_texto text) returns date language plpgsql immutable set search_path = public as $$
declare m text[] := regexp_match(coalesce(p_texto, ''), '^\s*(\d{1,2})/(\d{1,2})/(\d{4})\s*$');
begin
  return make_date(m[3]::int, m[2]::int, m[1]::int);
exception when others then return null;
end $$;

-- Los campos del fichero de Cegid, sin mirar tildes ni mayúsculas.
create or replace function public._lab_convenio_campos(p_datos jsonb) returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_object_agg(public._lab_norm(k.key), btrim(k.value)), '{}') from jsonb_each_text(coalesce(p_datos, '{}')) k where public._lab_norm(k.key) is not null and btrim(k.value) <> ''
$$;

-- «20/06» es «06-20».
create or replace function public._lab_convenio_mesdia(p_texto text, p_patron text) returns text language sql immutable set search_path = public as $$
  select case when m[1]::int between 1 and 31 and m[2]::int between 1 and 12 then lpad(m[2], 2, '0') || '-' || lpad(m[1], 2, '0') end from regexp_match(p_texto, p_patron, 'i') m
$$;

-- Las horas, las vacaciones y las pagas de la versión que rige hoy, en la cabecera que leen las listas. Si la que rige es la de Cegid, lo que él trajo. Si ya está igual, no la toca.
create or replace function public._lab_convenio_cabecera(p_account uuid, p_codigo text) returns void
language plpgsql set search_path = public as $$
declare v public.lab_convenio_version; j jsonb; v_pagas text[]; v_vac text; d jsonb;
begin
  select * into v from public.lab_convenio_version x where x.id = public._lab_convenio_version_en(p_account, p_codigo, (now() at time zone 'Europe/Madrid')::date);
  if v.id is null then return; end if;
  j := (select r.valor from public.lab_convenio_regla r where r.version_id = v.id and r.clave = 'jornada');
  v_vac := (select r.texto from public.lab_convenio_regla r where r.version_id = v.id and r.clave = 'vacaciones');
  if v.origen = 'cegid' then
    d := (select public._lab_convenio_campos(c.datos) from public.lab_convenio c where c.account_id = p_account and c.codigo = p_codigo);
    v_pagas := array[d ->> 'paga 13', d ->> 'paga 14'];
    if v_pagas[1] is null and v_pagas[2] is null then v_pagas := (select array[c.paga_13, c.paga_14] from public.lab_convenio c where c.account_id = p_account and c.codigo = p_codigo); end if;
  else
    v_pagas := array(select p.nombre from public.lab_convenio_paga p where p.version_id = v.id order by p.orden);
    insert into public.lab_convenio (account_id, codigo, nombre, codigo_oficial) values (p_account, p_codigo, v.nombre, v.codigo_oficial) on conflict (account_id, codigo) do nothing;
  end if;
  update public.lab_convenio c set horas_anuales = n.anio, horas_dia = n.dia, vacaciones = n.vac, paga_13 = v_pagas[1], paga_14 = v_pagas[2], updated_at = now()
    from (select coalesce((j ->> 'horas_anio')::numeric, x.horas_anuales) as anio, coalesce((j ->> 'horas_dia')::numeric, x.horas_dia) as dia, coalesce(v_vac, x.vacaciones) as vac
            from public.lab_convenio x where x.account_id = p_account and x.codigo = p_codigo) n
   where c.account_id = p_account and c.codigo = p_codigo
     and (c.horas_anuales, c.horas_dia, c.vacaciones, c.paga_13, c.paga_14) is distinct from (n.anio, n.dia, n.vac, v_pagas[1], v_pagas[2]);
end $$;

create or replace function public._lab_convenio_de_cegid(p_account uuid, p_codigo text) returns uuid
language plpgsql set search_path = public as $$
declare c public.lab_convenio; v_id uuid; v_desde date; v_supuesto boolean; d jsonb;
begin
  -- Al borrar la cuenta entera, no queda nada que guardar.
  if not exists (select 1 from public.accounts a where a.id = p_account) or nullif(btrim(p_codigo), '') is null then return null; end if;
  select * into c from public.lab_convenio x where x.account_id = p_account and x.codigo = p_codigo;
  if coalesce(c.datos, '{}') = '{}' and c.lote_id is null and not exists (select 1 from public.lab_convenio_tabla t where t.account_id = p_account and t.convenio_codigo = p_codigo) then
    -- Se ha borrado lo que había: su versión deja de regir.
    update public.lab_convenio_version v set estado = 'sustituida' where v.account_id = p_account and v.convenio_codigo = p_codigo and v.origen = 'cegid' and v.estado = 'vigente';
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('lab_convenio:' || p_account::text, 0));
  d := public._lab_convenio_campos(c.datos);
  -- Sin fecha, la que ya tuviera la de Cegid; si no, la de la primera que haya revisado una persona, que manda, o el año en curso. Nunca una posterior a lo revisado.
  v_desde := public._lab_convenio_fecha(d ->> 'fecha revision');
  v_supuesto := v_desde is null;
  v_desde := coalesce(v_desde,
    (select max(v.desde) from public.lab_convenio_version v where v.account_id = p_account and v.convenio_codigo = p_codigo and v.origen = 'cegid' and v.estado <> 'borrador'),
    (select min(v.desde) from public.lab_convenio_version v where v.account_id = p_account and v.convenio_codigo = p_codigo and v.estado = 'vigente'),
    date_trunc('year', now() at time zone 'Europe/Madrid')::date);
  -- Lo que ya ha revisado una persona para ese mismo día manda sobre lo de Cegid.
  if exists (select 1 from public.lab_convenio_version v where v.account_id = p_account and v.convenio_codigo = p_codigo and v.desde = v_desde and v.estado = 'vigente' and v.origen <> 'cegid') then
    perform public._lab_convenio_cabecera(p_account, p_codigo);
    return null;
  end if;
  insert into public.lab_convenio_version as v (account_id, convenio_codigo, codigo_oficial, nombre, desde, desde_supuesto, estado, origen, nota, dudas)
  values (p_account, p_codigo, coalesce(d ->> 'codigo oficial', c.codigo_oficial), coalesce(d ->> 'nombre', c.nombre, p_codigo), v_desde, v_supuesto, 'vigente', 'cegid', d ->> 'observaciones',
          case when v_supuesto then array['Cegid no dice desde cuándo vale.'] else '{}' end)
  on conflict (account_id, convenio_codigo, desde) where estado = 'vigente' do update set desde_supuesto = excluded.desde_supuesto, codigo_oficial = excluded.codigo_oficial, nombre = excluded.nombre, nota = excluded.nota, dudas = excluded.dudas
  returning v.id into v_id;

  delete from public.lab_convenio_importe i where i.version_id = v_id;
  insert into public.lab_convenio_importe (version_id, categoria, categoria_nombre, concepto_codigo, concepto_nombre, importe, unidad, modo_pago)
  select v_id, t.categoria, t.categoria_nombre, t.concepto_codigo, t.concepto_nombre, t.importe,
         case when m.modo like '%paga%' then 'paga' when m.modo like '%hora%' then 'hora' when m.modo ~ '\mdia' then 'dia' when m.modo ~ '\m(ano|anual)' then 'anio' else 'mes' end, t.modo_pago
    from public.lab_convenio_tabla t cross join lateral (select coalesce(public._lab_norm(t.modo_pago), '') as modo) m
   where t.account_id = p_account and t.convenio_codigo = p_codigo and btrim(t.categoria) <> '' and t.categoria <> '*' and btrim(t.concepto_codigo) <> '';

  delete from public.lab_convenio_paga p where p.version_id = v_id;
  insert into public.lab_convenio_paga (version_id, orden, nombre, dia_pago, devengo_desde, devengo_hasta)
  select v_id, x.n, btrim(regexp_replace(x.texto, ',\s*(pago|devengo).*$', '', 'i')), public._lab_convenio_mesdia(x.texto, 'pago\s+(\d{1,2})/(\d{1,2})'),
         public._lab_convenio_mesdia(x.texto, 'devengo\s+(\d{1,2})/(\d{1,2})'), public._lab_convenio_mesdia(x.texto, 'devengo\s+\d{1,2}/\d{1,2}\s*-\s*(\d{1,2})/(\d{1,2})')
    from (select substr(k.key, 6)::int as n, k.value as texto from jsonb_each_text(d) k where k.key ~ '^paga [0-9]{1,2}$'
          union all select 13, c.paga_13 where not d ? 'paga 13' and btrim(c.paga_13) <> ''
          union all select 14, c.paga_14 where not d ? 'paga 14' and btrim(c.paga_14) <> '') x;

  delete from public.lab_convenio_regla r where r.version_id = v_id;
  insert into public.lab_convenio_regla (version_id, clave, valor, texto)
  select v_id, 'jornada', jsonb_strip_nulls(jsonb_build_object('horas_anio', h.anio, 'horas_dia', h.dia)), null
    from (select coalesce(public._lab_num(d ->> 'horas anuales'), c.horas_anuales) as anio, coalesce(public._lab_num(d ->> 'horas dia'), c.horas_dia) as dia) h where h.anio is not null or h.dia is not null
  union all select v_id, 'vacaciones', '{}', coalesce(d ->> 'vacaciones', c.vacaciones) where coalesce(d ->> 'vacaciones', c.vacaciones) is not null;
  perform public._lab_convenio_cabecera(p_account, p_codigo);
  return v_id;
end $$;
comment on function public._lab_convenio_de_cegid(uuid, text) is 'NOM1c (27/12/2026). Pasa a su versión lo que Cegid trajo de un convenio. La llaman los disparadores de lab_convenio y lab_convenio_tabla.';

create or replace function public._lab_convenio_al_traer() returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_op = 'DELETE' and tg_table_name = 'lab_convenio' then
    perform public._lab_convenio_de_cegid(old.account_id, old.codigo);
  elsif tg_table_name = 'lab_convenio' then
    perform public._lab_convenio_de_cegid(new.account_id, new.codigo);
  else
    for r in select distinct f.account_id, f.convenio_codigo from filas f loop perform public._lab_convenio_de_cegid(r.account_id, r.convenio_codigo); end loop;
  end if;
  return null;
end $$;

drop trigger if exists lab_convenio_a_version on public.lab_convenio;
create trigger lab_convenio_a_version after insert or delete or update of datos, lote_id, codigo_oficial on public.lab_convenio for each row execute function public._lab_convenio_al_traer();
drop trigger if exists lab_convenio_tabla_entra on public.lab_convenio_tabla;
create trigger lab_convenio_tabla_entra after insert on public.lab_convenio_tabla referencing new table as filas for each statement execute function public._lab_convenio_al_traer();
drop trigger if exists lab_convenio_tabla_cambia on public.lab_convenio_tabla;
create trigger lab_convenio_tabla_cambia after update on public.lab_convenio_tabla referencing new table as filas for each statement execute function public._lab_convenio_al_traer();
drop trigger if exists lab_convenio_tabla_sale on public.lab_convenio_tabla;
create trigger lab_convenio_tabla_sale after delete on public.lab_convenio_tabla referencing old table as filas for each statement execute function public._lab_convenio_al_traer();

select public._lab_convenio_de_cegid(x.account_id, x.codigo) from (select account_id, codigo from public.lab_convenio union select distinct account_id, convenio_codigo from public.lab_convenio_tabla) x;

-- ═════════════════════════ 4 · Copiar, corregir, comparar y activar ═════════════════════════
-- Un convenio vale para todas las empresas del despacho: cambiarlo pide lo mismo que cambiar un concepto (_lab_concepto_puede).
create or replace function public._lab_convenio_poner(p_version uuid, p_datos jsonb) returns void
language plpgsql set search_path = public as $$
begin
  if p_datos ? 'importes' then
    delete from public.lab_convenio_importe i where i.version_id = p_version;
    insert into public.lab_convenio_importe (version_id, categoria, categoria_nombre, grupo_profesional, grupo_cotizacion, concepto_codigo, concepto_nombre, importe, unidad, cada_mes, meses, pagina, duda)
    select p_version, btrim(x.categoria), x.nombre, x.grupo_profesional, x.grupo_cotizacion, btrim(x.concepto), x.concepto_nombre, x.importe, coalesce(x.unidad, 'mes'), coalesce(x.cada_mes, true), coalesce(x.meses, 12), x.pagina, x.duda
      from jsonb_to_recordset(p_datos -> 'importes') x(categoria text, nombre text, grupo_profesional text, grupo_cotizacion int, concepto text, concepto_nombre text, importe numeric, unidad text, cada_mes boolean,
        meses int, pagina text, duda text);
  end if;
  if p_datos ? 'pagas' then
    delete from public.lab_convenio_paga p where p.version_id = p_version;
    insert into public.lab_convenio_paga (version_id, orden, nombre, devengo_desde, devengo_hasta, dia_pago, conceptos, dias, prorratea, pagina, duda)
    select p_version, x.n, x.p ->> 'nombre', x.p ->> 'devengo_desde', x.p ->> 'devengo_hasta', x.p ->> 'dia_pago',
           case when jsonb_typeof(x.p -> 'conceptos') = 'array' then array(select jsonb_array_elements_text(x.p -> 'conceptos')) end, coalesce((x.p ->> 'dias')::int, 30), (x.p ->> 'prorratea')::boolean, x.p ->> 'pagina', x.p ->> 'duda'
      from jsonb_array_elements(p_datos -> 'pagas') with ordinality x(p, n);
  end if;
  if p_datos ? 'reglas' then
    delete from public.lab_convenio_regla r where r.version_id = p_version;
    insert into public.lab_convenio_regla (version_id, clave, valor, articulo, pagina, texto, duda)
    select p_version, x.clave, coalesce(x.valor, '{}'), x.articulo, x.pagina, x.texto, x.duda
      from jsonb_to_recordset(p_datos -> 'reglas') x(clave text, valor jsonb, articulo text, pagina text, texto text, duda text);
  end if;
end $$;

-- Lo que hay que mirar antes de fiarse de una versión.
create or replace function public._lab_convenio_dudas(p_version uuid) returns text[]
language sql stable set search_path = public as $$
  select coalesce(array_agg(d.duda order by d.orden, d.duda), '{}') from (
    select 1 as orden, unnest(v.dudas) as duda from public.lab_convenio_version v where v.id = p_version
    union select 1, 'No dice de qué boletín sale.' from public.lab_convenio_version v where v.id = p_version and v.origen <> 'cegid' and (v.boletin is null or v.enlace is null)
    union select 1, 'No dice en qué grupo de cotización va cada categoría.' from public.lab_convenio_version v
           where v.id = p_version and v.origen <> 'cegid' and exists (select 1 from public.lab_convenio_importe i where i.version_id = v.id and i.categoria <> '*' and i.grupo_cotizacion is null)
    union select 2, i.duda from public.lab_convenio_importe i where i.version_id = p_version and i.duda is not null
    union select 3, p.duda from public.lab_convenio_paga p where p.version_id = p_version and p.duda is not null
    union select 4, r.duda from public.lab_convenio_regla r where r.version_id = p_version and r.duda is not null) d
$$;

-- p_codigo: con qué código queda en el despacho; al copiar de la biblioteca hace falta. p_desde: desde cuándo; si no se dice, el de la copiada.
-- p_subida: tanto por ciento que suben todos los importes. Es una propuesta: hasta que se active no cambia nada.
create or replace function public.lab_convenio_copiar(p_version uuid, p_codigo text default null, p_desde date default null, p_subida numeric default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa(); o public.lab_convenio_version; v_id uuid; v_codigo text; v_desde date; v_igual boolean;
begin
  if v_acc is null or not public._lab_concepto_puede(v_acc, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  select * into o from public.lab_convenio_version v where v.id = p_version and (v.account_id is null or v.account_id = v_acc);
  if o.id is null then raise exception 'NO_EXISTE' using errcode = '22023'; end if;
  v_codigo := coalesce(nullif(btrim(p_codigo), ''), case when o.account_id is not null then o.convenio_codigo end);
  v_desde := coalesce(p_desde, o.desde);
  if v_codigo is null then return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'codigo', 'mensaje', 'Falta con qué código queda en el despacho.'))); end if;
  if p_subida is not null and (p_subida <= -100 or p_subida > 100) then
    return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'subida', 'mensaje', 'La subida es un porcentaje.')));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('lab_convenio:' || v_acc::text, 0));
  if exists (select 1 from public.lab_convenio_version v where v.account_id = v_acc and v.convenio_codigo = v_codigo and v.desde = v_desde and v.estado = 'borrador') then
    return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'desde', 'mensaje', 'Ya hay un borrador de ese convenio desde ese día.')));
  end if;
  -- Con otra fecha u otros importes ya no es lo que dice aquel boletín.
  v_igual := v_desde = o.desde and coalesce(p_subida, 0) = 0;
  insert into public.lab_convenio_version (account_id, convenio_codigo, codigo_oficial, nombre, desde, hasta, origen, boletin, publicado, enlace, padre, nota, dudas, creado_por)
  values (v_acc, v_codigo, o.codigo_oficial, o.nombre, v_desde, case when v_igual then o.hasta end, case when v_igual and o.origen = 'boletin' then 'boletin' else 'mano' end,
          case when v_igual then o.boletin end, case when v_igual then o.publicado end, case when v_igual then o.enlace end, o.id,
          case when v_igual then o.nota else 'Copiada de la que empieza el ' || to_char(o.desde, 'DD/MM/YYYY') || case when coalesce(p_subida, 0) <> 0 then ', con una subida del ' || replace(trim_scale(p_subida)::text, '.', ',') || ' %.' else '.' end end,
          o.dudas, auth.uid()) returning id into v_id;
  insert into public.lab_convenio_importe (version_id, categoria, categoria_nombre, grupo_profesional, grupo_cotizacion, concepto_codigo, concepto_nombre, importe, unidad, cada_mes, meses, modo_pago, pagina, duda)
  select v_id, i.categoria, i.categoria_nombre, i.grupo_profesional, i.grupo_cotizacion, i.concepto_codigo, i.concepto_nombre,
         case when coalesce(p_subida, 0) = 0 then i.importe else round(i.importe * (1 + p_subida / 100), 2) end, i.unidad, i.cada_mes, i.meses, i.modo_pago, case when v_igual then i.pagina end, i.duda
    from public.lab_convenio_importe i where i.version_id = o.id;
  insert into public.lab_convenio_paga select v_id, p.orden, p.nombre, p.devengo_desde, p.devengo_hasta, p.dia_pago, p.conceptos, p.dias, p.prorratea, p.pagina, p.duda from public.lab_convenio_paga p where p.version_id = o.id;
  insert into public.lab_convenio_regla select v_id, r.clave, r.valor, r.articulo, r.pagina, r.texto, r.duda from public.lab_convenio_regla r where r.version_id = o.id;
  return jsonb_build_object('ok', true, 'id', v_id, 'codigo', v_codigo, 'desde', v_desde, 'dudas', to_jsonb(public._lab_convenio_dudas(v_id)));
end $$;
comment on function public.lab_convenio_copiar(uuid, text, date, numeric) is 'NOM1c (27/12/2026). Hace un borrador del despacho desde una versión de la biblioteca o suya, para adoptarla o para el año siguiente. No cambia ninguna nómina.';

-- Cambia un borrador. De lo que venga (nombre, desde, hasta, boletin, publicado, enlace, nota, dudas, importes, pagas, reglas), se pone entero; lo que no, se queda.
create or replace function public.lab_convenio_guardar(p_version uuid, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa(); o public.lab_convenio_version; n public.lab_convenio_version; c_a_mano constant text := 'Se ha cambiado algo a mano sobre lo leído en el boletín.';
begin
  if v_acc is null or not public._lab_concepto_puede(v_acc, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if jsonb_typeof(p_datos) is distinct from 'object' then raise exception 'DATOS_MAL_FORMADOS' using errcode = '22023'; end if;
  select * into o from public.lab_convenio_version v where v.id = p_version and v.account_id = v_acc for update;
  if o.id is null then raise exception 'NO_EXISTE' using errcode = '22023'; end if;
  if o.estado <> 'borrador' then return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'version', 'mensaje', 'Solo se cambia un borrador: haz una copia.'))); end if;
  begin
    n := jsonb_populate_record(o, (select coalesce(jsonb_object_agg(k.key, k.value), '{}') from jsonb_each(p_datos) k where k.key in ('nombre', 'desde', 'hasta', 'boletin', 'publicado', 'enlace', 'nota', 'dudas')));
    update public.lab_convenio_version v set nombre = n.nombre, desde = n.desde, hasta = n.hasta, boletin = n.boletin, publicado = n.publicado, enlace = n.enlace, nota = n.nota, dudas = coalesce(n.dudas, '{}') where v.id = o.id;
    perform public._lab_convenio_poner(o.id, p_datos);
    -- Lo que se cambia a mano ya no es lo leído en el boletín.
    if o.origen = 'boletin' and p_datos ?| array['desde', 'importes', 'pagas', 'reglas'] then
      update public.lab_convenio_version v set origen = 'mano', dudas = array_append(array_remove(v.dudas, c_a_mano), c_a_mano) where v.id = o.id;
    end if;
  exception
    when unique_violation then return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'version', 'mensaje', 'Hay algo repetido: una categoría con el mismo concepto dos veces, u otro borrador desde ese día.')));
    when check_violation or not_null_violation or invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range or invalid_parameter_value then
      return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'version', 'mensaje', 'Hay un dato que no vale: ' || sqlerrm)));
  end;
  return jsonb_build_object('ok', true, 'id', o.id, 'dudas', to_jsonb(public._lab_convenio_dudas(o.id)));
end $$;
comment on function public.lab_convenio_guardar(uuid, jsonb) is 'NOM1c (27/12/2026). Cambia un borrador de convenio del despacho. Lo vigente no se cambia: se copia.';

-- De cada concepto que rige ese día: de cuál de base nace, si entra en las pagas y si es sueldo fijo (lo que se compara con el convenio), como en bruto.ts.
create or replace function public._lab_convenio_raices(p_account uuid, p_fecha date) returns table (codigo text, raiz text, en_extra boolean, sueldo boolean)
language sql stable set search_path = public set jit = off as $$
  with recursive c as materialized (select * from public._lab_concepto_resolver(p_account, p_fecha)),
  r(codigo, raiz, sigue, n) as (
    select x.codigo, case when not x.propio then x.codigo when x.padre_base then x.padre end, case when x.propio and not x.padre_base then x.padre end, 0 from c x
    union all
    select r.codigo, case when not x.propio then x.codigo when x.padre_base then x.padre end, case when x.propio and not x.padre_base then x.padre end, r.n + 1 from r join c x on x.codigo = r.sigue where r.sigue is not null and r.n < 20
  )
  select c.codigo, max(r.raiz), bool_or(c.en_extra), bool_or(c.clase = 'salarial' and c.proporcional <> 'nada') from c left join r on r.codigo = c.codigo group by c.codigo
$$;

-- Lo que cobra al año cada categoría, a jornada completa, con las pagas y sin antigüedad. Nulo: paga por horas o por pagas sueltas, o falta un importe, y no se sabe.
create or replace function public._lab_convenio_anual(p_account uuid, p_version uuid) returns table (categoria text, nombre text, anual numeric)
language sql stable set search_path = public set jit = off as $$
  with v as (select x.desde from public.lab_convenio_version x where x.id = p_version),
  c as materialized (select r.* from v, public._lab_convenio_raices(p_account, v.desde) r),
  f as (select i.*, c.raiz, coalesce(c.en_extra, false) as en_extra from public._lab_convenio_filas(p_version) i left join c on c.codigo = i.concepto_codigo
         where i.cada_mes and coalesce(c.raiz, '') <> 'antiguedad' and coalesce(c.sueldo, true))
  select f.categoria, min(f.categoria_nombre), case when bool_or(f.unidad in ('hora', 'paga') or f.importe is null) then null else
      round(sum(case f.unidad when 'mes' then f.importe * (f.meses + p.dias / 30.0) when 'dia' then f.importe * (365 + p.dias) else f.importe end), 2) end
    from f cross join lateral (select coalesce(sum(q.dias), 0) as dias from public.lab_convenio_paga q
                                where q.version_id = p_version and case when q.conceptos is null then f.en_extra else f.concepto_codigo = any (q.conceptos) or f.raiz = any (q.conceptos) end) p
   group by f.categoria
$$;

-- Antes de activar: a quién le cambia, cuánto y qué lo absorbe. No escribe nada. Lo de cada persona va a su jornada, al año, con las pagas y sin antigüedad.
create or replace function public.lab_convenio_comparar(p_version uuid) returns jsonb
language plpgsql stable security definer set search_path = public set jit = off as $$
declare v_acc uuid := public._cuenta_activa(); n public.lab_convenio_version; a public.lab_convenio_version; v_hoy date := (now() at time zone 'Europe/Madrid')::date; v_dia date; r jsonb;
begin
  if v_acc is null or not public._lab_concepto_puede(v_acc, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  select * into n from public.lab_convenio_version v where v.id = p_version and v.account_id = v_acc;
  if n.id is null then raise exception 'NO_EXISTE' using errcode = '22023'; end if;
  v_dia := greatest(n.desde, v_hoy);
  select * into a from public.lab_convenio_version v where v.account_id = v_acc and v.convenio_codigo = n.convenio_codigo and v.estado = 'vigente' and v.desde <= n.desde and v.id <> n.id order by v.desde desc limit 1;
  with antes as materialized (select * from public._lab_convenio_anual(v_acc, a.id)), luego as materialized (select * from public._lab_convenio_anual(v_acc, n.id)),
  raices as materialized (select * from public._lab_convenio_raices(v_acc, v_dia)),
  gente as (
    select e.id, e.name, e.company_id, k.id as contrato, c.*
      from public.lab_contrato k join public.employees e on e.id = k.employee_id
      cross join lateral (select x.categoria, x.jornada, case when x.jornada = 'completa' then 1 when x.jornada = 'parcial' and x.coef_parcial > 0 and x.coef_parcial < 1 then x.coef_parcial end as coef,
                                 x.pagas_anuales, x.pagas_prorrateadas, public._lab_convenio_de(v_acc, e.company_id, coalesce(x.location_id, e.location_id), x.convenio_codigo) as convenio
                            from public.lab_contrato_condicion x where x.contrato_id = k.id and x.vigente_desde <= least(v_dia, coalesce(k.fecha_baja, v_dia)) order by x.vigente_desde desc limit 1) c
     where k.account_id = v_acc and (k.fecha_baja is null or k.fecha_baja >= n.desde) and (k.fecha_alta is null or k.fecha_alta <= v_dia)
  ), sueldo as (
    -- Lo pactado, al año. Lo copiado de la última nómina de Cegid no se sabe si es de un mes entero: no se usa.
    select g.contrato, bool_or(s.lote_id is not null) as sin_confirmar, bool_or(z.raiz = 'salario_base') as con_base,
           sum(s.importe * case when s.periodicidad = 'paga' then coalesce(g.pagas_anuales, 12) when z.en_extra and g.pagas_prorrateadas is not true then coalesce(g.pagas_anuales, 12) else 12 end) filter (where z.sueldo and z.raiz is distinct from 'antiguedad') as anual
      from gente g join lateral (select distinct on (x.concepto_codigo) x.* from public.lab_persona_concepto x where x.contrato_id = g.contrato and x.origen = 'pactado' and x.vigente_desde <= v_dia
                                  order by x.concepto_codigo, x.vigente_desde desc) s on s.vigente_hasta is null or s.vigente_hasta >= v_dia
      left join raices z on z.codigo = case when s.concepto_codigo = 'SALARIO_BASE' then 'salario_base' else s.concepto_codigo end
     group by g.contrato
  ), filas as (
    select g.id, g.name, g.company_id, g.contrato, g.categoria, l.nombre, g.coef, round(t.anual * g.coef, 2) as antes, round(l.anual * g.coef, 2) as luego, case when s.con_base and not s.sin_confirmar then round(s.anual, 2) end as cobra,
           case when nullif(btrim(g.categoria), '') is null then 'sin_categoria' when l.categoria is null then 'categoria_desconocida' when g.coef is null then 'sin_jornada' when l.anual is null then 'no_se_calcula'
                when s.con_base and s.sin_confirmar then 'sueldo_sin_confirmar' when s.con_base is not true and t.anual is null then 'sin_tabla_antes' end as falta
      from gente g left join antes t on t.categoria = g.categoria left join luego l on l.categoria = g.categoria left join sueldo s on s.contrato = g.contrato
     where g.convenio = n.convenio_codigo
  ), cuentas as (
    -- Con sueldo pactado, solo sube lo que le falte para llegar a la tabla; lo demás lo absorbe lo que cobraba de más, si el despacho decide absorber.
    select f.*, case when f.falta is not null then null when f.cobra is null then f.luego - f.antes else greatest(0, f.luego - f.cobra) end as sube,
           case when f.falta is null and f.cobra is not null and f.antes is not null then greatest(0, least(f.luego - f.antes, f.cobra - f.antes)) end as absorbe
      from filas f
  )
  select jsonb_build_object(
    'personas', count(*), 'suben', count(*) filter (where c.sube > 0), 'bajan', count(*) filter (where c.sube < 0), 'igual', count(*) filter (where c.sube = 0), 'por_mirar', count(*) filter (where c.sube is null),
    'sube_al_anio', coalesce(sum(c.sube), 0),
    'filas', coalesce(jsonb_agg(jsonb_build_object('employee_id', c.id, 'nombre', c.name, 'empresa', c.company_id, 'contrato_id', c.contrato, 'categoria', c.categoria, 'categoria_nombre', c.nombre, 'jornada', c.coef,
      'antes', c.antes, 'luego', c.luego, 'cobra', c.cobra, 'sube', c.sube, 'absorbe', c.absorbe, 'falta', c.falta) order by c.falta nulls last, c.sube desc nulls last, c.name), '[]')) into r from cuentas c;
  return jsonb_build_object('version', n.id, 'codigo', n.convenio_codigo, 'nombre', n.nombre, 'desde', n.desde, 'antes', a.id, 'antes_desde', a.desde,
    -- Los meses ya pasados que habría que pagar. Lo que suman lo calcula NOM4.
    'atrasos_desde', case when n.desde < date_trunc('month', v_hoy)::date then n.desde end,
    'categorias', (select coalesce(jsonb_agg(jsonb_build_object('categoria', coalesce(t.categoria, l.categoria), 'nombre', coalesce(l.nombre, t.nombre), 'antes', t.anual, 'luego', l.anual) order by coalesce(t.categoria, l.categoria)), '[]')
                     from public._lab_convenio_anual(v_acc, a.id) t full join public._lab_convenio_anual(v_acc, n.id) l on l.categoria = t.categoria where t.anual is distinct from l.anual),
    'dudas', to_jsonb(public._lab_convenio_dudas(n.id))) || r;
end $$;
comment on function public.lab_convenio_comparar(uuid) is 'NOM1c (27/12/2026). Quién cambia, cuánto al año y qué lo absorbe si se activa esa versión. Sumied no absorbe nada solo. No escribe.';

-- p_confirma: true si quien activa ha mirado las dudas que se le han enseñado.
create or replace function public.lab_convenio_activar(p_version uuid, p_confirma boolean default false) returns jsonb
language plpgsql security definer set search_path = public set jit = off as $$
declare v_acc uuid := public._cuenta_activa(); n public.lab_convenio_version; v_faltan jsonb := '[]'; v_dudas text[]; v_txt text; v_antes uuid; v_ant jsonb;
begin
  if v_acc is null or not public._lab_concepto_puede(v_acc, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  -- En el mismo orden que el volcado de Cegid, que primero escribe la cabecera.
  perform 1 from public.lab_convenio c where c.account_id = v_acc order by c.codigo for update;
  perform pg_advisory_xact_lock(hashtextextended('lab_convenio:' || v_acc::text, 0));
  select * into n from public.lab_convenio_version v where v.id = p_version and v.account_id = v_acc for update;
  if n.id is null then raise exception 'NO_EXISTE' using errcode = '22023'; end if;
  if n.estado <> 'borrador' then return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'version', 'mensaje', 'No es un borrador.'))); end if;

  if not exists (select 1 from public.lab_convenio_importe i where i.version_id = n.id and i.categoria <> '*') then
    v_faltan := v_faltan || jsonb_build_object('campo', 'importes', 'mensaje', 'No tiene ninguna categoría.');
  end if;
  v_txt := (select string_agg(distinct i.concepto_codigo, ', ') from public.lab_convenio_importe i where i.version_id = n.id and i.cada_mes and (i.importe is null or i.importe < 0));
  if v_txt is not null then v_faltan := v_faltan || jsonb_build_object('campo', 'importes', 'mensaje', 'Hay importes vacíos o negativos: ' || v_txt || '.'); end if;
  v_txt := (select string_agg(distinct i.concepto_codigo, ', ') from public.lab_convenio_importe i where i.version_id = n.id and i.cada_mes
              and not exists (select 1 from public._lab_convenio_raices(v_acc, n.desde) r where r.codigo = i.concepto_codigo));
  if v_txt is not null then v_faltan := v_faltan || jsonb_build_object('campo', 'importes', 'mensaje', 'Hay conceptos que no están en el despacho: ' || v_txt || '.'); end if;
  v_txt := (with r as materialized (select * from public._lab_convenio_raices(v_acc, n.desde))
            select string_agg(x.categoria, ', ' order by x.categoria) from (select f.categoria from public._lab_convenio_filas(n.id) f left join r on r.codigo = f.concepto_codigo
              group by f.categoria having count(*) filter (where f.cada_mes and r.raiz = 'salario_base' and f.importe > 0) <> 1) x);
  if v_txt is not null then v_faltan := v_faltan || jsonb_build_object('campo', 'importes', 'mensaje', 'Cada categoría lleva un sueldo base, y solo uno: ' || left(v_txt, 200) || '.'); end if;
  if exists (select 1 from public.lab_convenio_importe i where i.version_id = n.id and i.cada_mes and i.unidad = 'paga') then
    v_faltan := v_faltan || jsonb_build_object('campo', 'importes', 'mensaje', 'Hay importes «por paga»: lo que forma cada paga se dice en las pagas, no en la tabla.');
  end if;
  if not exists (select 1 from public.lab_convenio_paga p where p.version_id = n.id) then v_faltan := v_faltan || jsonb_build_object('campo', 'pagas', 'mensaje', 'Faltan las pagas extra.'); end if;
  v_ant := (select r.valor from public.lab_convenio_regla r where r.version_id = n.id and r.clave = 'antiguedad');
  if v_ant is null then
    v_faltan := v_faltan || jsonb_build_object('campo', 'antiguedad', 'mensaje', 'Falta decir si hay antigüedad y cada cuánto.');
  elsif coalesce(v_ant ->> 'tipo', '') not in ('no', 'veces', 'porcentaje') or coalesce(v_ant ->> 'cuenta', 'dia') not in ('dia', 'mes', 'mes_siguiente')
     or (v_ant ->> 'tipo' <> 'no' and (coalesce(jsonb_typeof(v_ant -> 'tramos'), '') <> 'array' or v_ant -> 'tramos' = '[]'
         or exists (select 1 from jsonb_array_elements(case when jsonb_typeof(v_ant -> 'tramos') = 'array' then v_ant -> 'tramos' else '[]' end) t
                     where jsonb_typeof(t -> 'anios') is distinct from 'number' or jsonb_typeof(t -> 'valor') is distinct from 'number' or (t ->> 'anios')::numeric < 0 or (t ->> 'valor')::numeric < 0))) then
    v_faltan := v_faltan || jsonb_build_object('campo', 'antiguedad', 'mensaje', 'La antigüedad no está bien escrita.');
  end if;
  if v_ant ->> 'tipo' = 'veces' then
    v_txt := (with r as materialized (select * from public._lab_convenio_raices(v_acc, n.desde))
              select string_agg(x.categoria, ', ' order by x.categoria) from (select f.categoria from public._lab_convenio_filas(n.id) f left join r on r.codigo = f.concepto_codigo
                group by f.categoria having count(*) filter (where f.cada_mes and r.raiz = 'antiguedad') <> 1) x);
    if v_txt is not null then v_faltan := v_faltan || jsonb_build_object('campo', 'antiguedad', 'mensaje', 'Hay antigüedad y falta cuánto es en: ' || left(v_txt, 200) || '.'); end if;
  end if;
  if v_faltan <> '[]' then return jsonb_build_object('ok', false, 'faltan', v_faltan); end if;
  v_dudas := public._lab_convenio_dudas(n.id);
  if v_dudas <> '{}' and p_confirma is not true then return jsonb_build_object('ok', false, 'confirmar', true, 'dudas', to_jsonb(v_dudas), 'faltan', '[]'::jsonb); end if;

  update public.lab_convenio_version v set estado = 'sustituida', sustituida_por = n.id where v.account_id = v_acc and v.convenio_codigo = n.convenio_codigo and v.desde = n.desde and v.estado = 'vigente' returning v.id into v_antes;
  update public.lab_convenio_version v set estado = 'vigente', revisado_por = auth.uid(), revisado_at = now() where v.id = n.id;
  perform public._lab_convenio_cabecera(v_acc, n.convenio_codigo);
  -- Un convenio que empieza más adelante también tiene que poder elegirse.
  insert into public.lab_convenio (account_id, codigo, nombre, codigo_oficial) values (v_acc, n.convenio_codigo, n.nombre, n.codigo_oficial) on conflict (account_id, codigo) do nothing;
  return jsonb_build_object('ok', true, 'id', n.id, 'codigo', n.convenio_codigo, 'desde', n.desde, 'sustituye', v_antes);
end $$;
comment on function public.lab_convenio_activar(uuid, boolean) is 'NOM1c (27/12/2026). Pone en vigor un borrador. Si falta algo no lo hace y lo dice; con dudas sin mirar, tampoco. La que había desde ese mismo día queda sustituida, no se borra.';

-- Borra un borrador, o quita una vigente que no debía estarlo (no la de Cegid) y vuelve la que había desde ese mismo día.
create or replace function public.lab_convenio_quitar(p_version uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public._cuenta_activa(); n public.lab_convenio_version; v_vuelve uuid;
begin
  if v_acc is null or not public._lab_concepto_puede(v_acc, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  -- En el mismo orden que el volcado de Cegid, que primero escribe la cabecera.
  perform 1 from public.lab_convenio c where c.account_id = v_acc order by c.codigo for update;
  perform pg_advisory_xact_lock(hashtextextended('lab_convenio:' || v_acc::text, 0));
  select * into n from public.lab_convenio_version v where v.id = p_version and v.account_id = v_acc for update;
  if n.id is null then raise exception 'NO_EXISTE' using errcode = '22023'; end if;
  if n.estado = 'borrador' then delete from public.lab_convenio_version v where v.id = n.id; return jsonb_build_object('ok', true, 'borrado', true); end if;
  if n.estado <> 'vigente' or n.origen = 'cegid' then
    return jsonb_build_object('ok', false, 'faltan', jsonb_build_array(jsonb_build_object('campo', 'version', 'mensaje', case when n.estado = 'vigente' then 'Es la que trajo Cegid: se sustituye por otra, no se quita.' else 'Ya no está en vigor.' end)));
  end if;
  update public.lab_convenio_version v set estado = 'sustituida' where v.id = n.id;
  update public.lab_convenio_version v set estado = 'vigente', sustituida_por = null where v.sustituida_por = n.id and v.estado = 'sustituida' and v.desde = n.desde returning v.id into v_vuelve;
  perform public._lab_convenio_cabecera(v_acc, n.convenio_codigo);
  return jsonb_build_object('ok', true, 'borrado', false, 'vuelve', v_vuelve);
end $$;
comment on function public.lab_convenio_quitar(uuid) is 'NOM1c (27/12/2026). Borra un borrador, o quita una versión vigente que no trajo Cegid y repone la que había desde ese día.';

-- ═════════════════════════ 5 · Quien ya leía las tablas ═════════════════════════
-- Se cambia solo lo que se nombra, sobre lo que hay puesto; si no está como se midió el 27/12, no se toca nada.
do $parches$
declare p record; v_def text; v_n int;
begin
  for p in select * from (values
      (1, 'public._nom_personas(uuid,uuid,integer,integer,uuid[])', $t$_nom_cuenta(c.cuenta_cotizacion) as cuenta, c.convenio_codigo, coalesce(c.location_id, s.centro) as su_centro$t$,
       $t$_nom_cuenta(c.cuenta_cotizacion) as cuenta, public._lab_convenio_de(p_account, p_company, coalesce(c.location_id, s.centro), c.convenio_codigo) as convenio_codigo, coalesce(c.location_id, s.centro) as su_centro$t$, 1),
      (2, 'public._nom_personas(uuid,uuid,integer,integer,uuid[])', $t$'convenio_codigo', c.convenio_codigo,$t$,
       $t$'convenio_codigo', public._lab_convenio_de(p_account, p_company, coalesce(c.location_id, s.centro), c.convenio_codigo),$t$, 1),
      (3, 'public._nom_personas(uuid,uuid,integer,integer,uuid[])', $t$jsonb_build_object('horas_dia', max(v.horas_dia)::text) from public.lab_convenio v where v.account_id = p_account and v.codigo = s.convenio_codigo)$t$,
       $t$jsonb_build_object(
                      'horas_dia', public._lab_convenio_horas_dia(p_account, s.convenio_codigo, s.hasta)::text,
                      -- NOM1c: las tablas de su convenio y su categoría que rigen algún día del mes.
                      'tablas', (select coalesce(jsonb_agg(t.tabla order by q.codigo, q.categoria, t.tabla ->> 'desde'), '[]')
                                   from (select distinct public._lab_convenio_de(p_account, p_company, coalesce(c.location_id, s.centro), c.convenio_codigo) as codigo, c.categoria
                                           from public.lab_contrato_condicion c, fechas f where c.contrato_id = s.contrato and c.vigente_desde <= f.ult) q
                                   cross join fechas f cross join lateral jsonb_array_elements(public._lab_convenio_tablas(p_account, q.codigo, q.categoria, f.pri, f.ult)) t(tabla)))
                      from (select 1) uno)$t$, 1),
      (5, 'public.lab_ficha(uuid)', $t$  v_conv   public.lab_convenio;$t$, $t$  v_conv   public.lab_convenio;
  v_cod    text;  -- NOM1c: su convenio o, si su contrato no lo dice, el de su centro o su empresa$t$, 1),
      (6, 'public.lab_ficha(uuid)', $t$  if cc.convenio_codigo is not null then$t$, $t$  if k.id is not null then v_cod := public._lab_convenio_de(e.account_id, e.company_id, coalesce(cc.location_id, e.location_id), cc.convenio_codigo); end if;
  if v_cod is not null then$t$, 1),
      (7, 'public.lab_ficha(uuid)', $t$codigo = cc.convenio_codigo;$t$, $t$codigo = v_cod;$t$, 1),
      (8, 'public.lab_ficha(uuid)', $t$if cc.categoria is not null and cc.convenio_codigo is not null then$t$, $t$if cc.categoria is not null and v_cod is not null then$t$, 1),
      (9, 'public.lab_ficha(uuid)', $t$public.lab_convenio_tabla$t$, $t$public.lab_convenio_vigente$t$, 3),
      (11, 'public.lab_ficha(uuid)', $t$and convenio_codigo = v_cod and categoria = cc.categoria$t$, $t$and convenio_codigo = v_cod and categoria = cc.categoria and concepto_codigo <> 'antiguedad'$t$, 1),
      (10, 'public.lab_ficha(uuid)', $t$and convenio_codigo = cc.convenio_codigo$t$, $t$and convenio_codigo = v_cod$t$, 2),
      (12, 'public.lab_ficha(uuid)', $t$and t.convenio_codigo = cc.convenio_codigo$t$, $t$and t.convenio_codigo = v_cod$t$, 1),
      (13, 'public.lab_ficha(uuid)', $t$  -- Su última nómina de Cegid$t$, $t$  -- Las pagas de la versión que rige, si la hay.
  v_pagas := coalesce((select 12 + (select count(*) from public.lab_convenio_paga p where p.version_id = x.version_id) from public.lab_convenio_vigente x where x.account_id = e.account_id and x.convenio_codigo = v_cod limit 1), v_pagas);

  -- Su última nómina de Cegid$t$, 1),
      (14, 'public.lab_ficha_guardar(uuid,jsonb)', $t$public.lab_convenio_tabla$t$, $t$public.lab_convenio_vigente$t$, 2),
      (15, 'public.lab_ficha_guardar(uuid,jsonb)', $t$coalesce(case when j_cond ? 'convenio_codigo' then j_cond ->> 'convenio_codigo' else cc.convenio_codigo end, '') <> ''$t$,
       $t$coalesce(public._lab_convenio_de(e.account_id, e.company_id, coalesce(case when j_cond ? 'location_id' then (j_cond ->> 'location_id')::uuid else cc.location_id end, e.location_id),
            case when j_cond ? 'convenio_codigo' then j_cond ->> 'convenio_codigo' else cc.convenio_codigo end), '') <> ''$t$, 1),
      (16, 'public.lab_ficha_guardar(uuid,jsonb)', $t$x.convenio_codigo = case when j_cond ? 'convenio_codigo' then j_cond ->> 'convenio_codigo' else cc.convenio_codigo end)$t$,
       $t$x.convenio_codigo = public._lab_convenio_de(e.account_id, e.company_id, coalesce(case when j_cond ? 'location_id' then (j_cond ->> 'location_id')::uuid else cc.location_id end, e.location_id),
                    case when j_cond ? 'convenio_codigo' then j_cond ->> 'convenio_codigo' else cc.convenio_codigo end))$t$, 2),
      (17, 'public.lab_alta_guardar(jsonb)', $t$from public.lab_convenio cv$t$, $t$from (select x.account_id, x.codigo, public._lab_convenio_horas_dia(x.account_id, x.codigo, v_alta) as horas_dia from public.lab_convenio x) cv$t$, 1),
      (18, 'public.lab_poner_categoria(uuid,text,text)', $t$public.lab_convenio_tabla$t$, $t$public.lab_convenio_vigente$t$, 1),
      (19, 'public.lab_poner_categoria(uuid,text,text)', $t$cc.convenio_codigo is null then$t$,
       $t$public._lab_convenio_de(k.account_id, k.company_id, coalesce(cc.location_id, (select x.location_id from public.employees x where x.id = k.employee_id)), cc.convenio_codigo) is null then$t$, 1),
      (20, 'public.lab_poner_categoria(uuid,text,text)', $t$convenio_codigo = cc.convenio_codigo and$t$,
       $t$convenio_codigo = public._lab_convenio_de(k.account_id, k.company_id, coalesce(cc.location_id, (select x.location_id from public.employees x where x.id = k.employee_id)), cc.convenio_codigo) and$t$, 1)
    ) as t(orden, firma, viejo, nuevo, veces) order by orden
  loop
    v_def := pg_get_functiondef(p.firma::regprocedure);
    -- Pasada dos veces, la segunda no hace nada.
    continue when position(p.nuevo in v_def) > 0;
    v_n := (length(v_def) - length(replace(v_def, p.viejo, ''))) / length(p.viejo);
    if v_n <> p.veces then raise exception 'NOM1c: % tiene % veces «%» y se esperaban %: no se toca nada.', p.firma, v_n, p.viejo, p.veces using errcode = 'P0001'; end if;
    execute replace(v_def, p.viejo, p.nuevo);
  end loop;
end $parches$;
create or replace function public._nom_motor() returns text language sql immutable set search_path = public as $$ select 'nom1c-1'::text $$;

-- ═════════════════════════ 6 · La biblioteca: lo leído en el boletín ═════════════════════════
-- Los dos que más se repiten. En borrador: aquí nadie los activa. Las cifras son las del boletín (docs/conta/fuentes/textos); lo que el boletín no dice o dice de dos maneras es una duda.
do $semilla$
declare v_id uuid;
begin
  -- Hostelería de Madrid. No incluye hospedaje, que tiene otro convenio (BOCM 121, 23/05/2026).
  if not exists (select 1 from public.lab_convenio_version v where v.account_id is null and v.convenio_codigo = '28002085011981' and v.desde = date '2025-01-01') then
    insert into public.lab_convenio_version (convenio_codigo, codigo_oficial, nombre, desde, hasta, origen, boletin, publicado, enlace, nota, dudas)
    values ('28002085011981', '28002085011981', 'Hostelería y actividades turísticas de la Comunidad de Madrid', '2025-01-01', null, 'boletin', 'BOCM 82', '2024-04-06', 'https://www.bocm.es/boletin/CM_Orden_BOCM/2024/04/06/BOCM-20240406-2.PDF',
      'Vigencia del 01/01/2023 al 31/12/2025. Se prorroga solo por plazos iguales si nadie lo denuncia (art. 5). El 27/12/2026 no se ha encontrado publicado el que lo sustituya. La tabla es la de 2025, la última.',
      array['Hay que comprobar si se ha publicado un convenio o una tabla posterior a la de 2025.', 'Aparte de la tabla: una mensualidad más en marzo a quien tenga 58 años y 10 de antigüedad (art. 30) y 56,25 € de quebranto de moneda a quien lleva la caja (transitoria 3.ª).',
        'La clase del establecimiento (A, B, C o catering) y el nivel de cada puesto están en el anexo I: hay que mirarlos para elegir la categoría.'])
    returning id into v_id;
    perform public._lab_convenio_poner(v_id, jsonb_build_object(
      'importes', (select jsonb_agg(jsonb_build_object('categoria', t.nivel || ' ' || t.clase, 'nombre', 'Nivel ' || t.nivel || case t.clase when 'D' then ', catering' else ', clase ' || t.clase end, 'concepto', 'salario_base', 'concepto_nombre', 'Salario base',
                      'importe', t.importe, 'unidad', 'mes', 'pagina', 'pág. 44') order by t.clase, t.importe desc)
                     from (values ('I', 'A', 1415.47), ('I', 'B', 1366.11), ('I', 'C', 1250.91), ('II-A', 'A', 1316.72), ('II-A', 'B', 1292.05), ('II-A', 'C', 1217.99), ('II-B', 'A', 1300.28), ('II-B', 'B', 1267.33), ('II-B', 'C', 1201.51),
                                  ('III', 'A', 1283.83), ('III', 'B', 1250.91), ('III', 'C', 1160.37), ('IV', 'A', 1217.99), ('IV', 'B', 1185.05), ('IV', 'C', 1127.42), ('V', 'A', 1152.15), ('V', 'B', 1119.22), ('V', 'C', 1086.31),
                                  ('I', 'D', 1459.95), ('II-A', 'D', 1409.21), ('II-B', 'D', 1356.77), ('II-C', 'D', 1307.48), ('III-A', 'D', 1277.36), ('III-B', 'D', 1225.38), ('IV', 'D', 1196.74), ('V', 'D', 1175.66)) t(nivel, clase, importe))
        || jsonb_build_array(
          jsonb_build_object('categoria', '*', 'concepto', 'plus_convenio', 'concepto_nombre', 'Plus convenio', 'importe', 191.22, 'unidad', 'mes', 'meses', 11, 'pagina', 'pág. 44',
            'duda', 'El plus convenio de quien ya estaba el 15/06/2019 se rige por el convenio anterior (art. 29). No se cobra en vacaciones.'),
          jsonb_build_object('categoria', '*', 'concepto', 'manutencion_especie', 'concepto_nombre', 'Manutención', 'importe', 57.82, 'unidad', 'mes', 'cada_mes', false, 'pagina', 'pág. 44',
            'duda', 'La manutención (57,82 € al mes si se paga en dinero) solo es de los establecimientos con restaurante o que hacen comidas (art. 28).'),
          jsonb_build_object('categoria', '*', 'concepto', 'plus_formacion', 'concepto_nombre', 'Plus compensatorio de formación', 'importe', 20, 'unidad', 'mes', 'cada_mes', false, 'pagina', 'pág. 26',
            'duda', 'Si la empresa no acredita la formación del año anterior, son 20 € más al mes (art. 31). No entra en las pagas.')),
      'pagas', jsonb_build_array(
        jsonb_build_object('nombre', 'Paga de junio', 'dia_pago', '06-20', 'pagina', 'pág. 23', 'duda', 'El convenio no dice qué conceptos forman las pagas ni las fechas exactas de devengo (art. 26: «por anualidades»). El plus convenio no entra.', 'conceptos', '["salario_base"]'::jsonb),
        jsonb_build_object('nombre', 'Paga de diciembre', 'dia_pago', '12-20', 'pagina', 'pág. 23', 'conceptos', '["salario_base"]'::jsonb)),
      'reglas', jsonb_build_array(
        jsonb_build_object('clave', 'jornada', 'valor', '{"horas_anio": 1800, "horas_semana": 40, "horas_dia": 8}'::jsonb, 'articulo', 'art. 14', 'pagina', 'pág. 16'),
        jsonb_build_object('clave', 'antiguedad', 'valor', '{"tipo": "no", "tramos": [], "cuenta": null}'::jsonb, 'articulo', 'disposición transitoria 2.ª', 'texto', 'Suprimida desde el 4/06/1997. Quien la tenía entonces la conserva como propia.'),
        jsonb_build_object('clave', 'complemento_it', 'valor', '{"hasta_meses": 18, "tramos": [{"causa": "accidente", "desde_dia": 1, "pct": 100}, {"causa": "enfermedad", "vez_en_el_anio": 1, "desde_dia": 1, "pct": 100}, {"causa": "enfermedad", "vez_en_el_anio": 2, "desde_dia": 4, "pct": 100}, {"causa": "hospitalizacion", "desde_dia": 1, "pct": 100}, {"causa": "cirugia", "desde_dia": 1, "pct": 100}]}'::jsonb,
          'articulo', 'arts. 39 y 40', 'pagina', 'pág. 28', 'texto', 'De la segunda baja del año en adelante, desde el cuarto día. Además, el importe del plus convenio los días de falta justificada. El art. 40 lo limita por absentismo.'),
        jsonb_build_object('clave', 'vacaciones', 'valor', '{"dias": 30, "tipo": "naturales"}'::jsonb, 'articulo', 'art. 18', 'pagina', 'pág. 19', 'texto', '30 días naturales'),
        jsonb_build_object('clave', 'prueba', 'texto', 'La del acuerdo estatal de hostelería (ALEH).', 'articulo', 'art. 8'),
        jsonb_build_object('clave', 'hora_extra', 'valor', '{"recargo_pct": 100}'::jsonb, 'articulo', 'art. 15', 'pagina', 'pág. 18'),
        jsonb_build_object('clave', 'nocturnidad', 'valor', '{"tramos": [{"desde": "22:00", "hasta": "00:00", "pct": 1}, {"desde": "00:00", "hasta": "08:00", "pct": 25}], "divisor": 160, "toda_desde_horas": 5}'::jsonb, 'articulo', 'art. 27', 'pagina', 'pág. 23',
          'texto', 'Sobre el salario base entre 160. Con cinco horas o más entre las 22 y las 8, toda la jornada va al 25 %.'),
        jsonb_build_object('clave', 'absorcion', 'texto', 'Lo del convenio, en su conjunto, se compensa con lo que ya hubiera (art. 6). No el plus de formación (art. 31) ni el plus convenio de quien ya estaba el 15/06/2019 (art. 29).', 'articulo', 'arts. 6, 29 y 31'))));
  end if;

  -- Transporte de mercancías por carretera de Madrid. No incluye logística y paquetería, que tiene otro convenio desde 2026 (BOCM 280, 21/11/2026).
  if not exists (select 1 from public.lab_convenio_version v where v.account_id is null and v.convenio_codigo = '28004115011982' and v.desde = date '2025-01-01') then
    insert into public.lab_convenio_version (convenio_codigo, codigo_oficial, nombre, desde, hasta, origen, boletin, publicado, enlace, nota, dudas)
    values ('28004115011982', '28004115011982', 'Transporte de mercancías por carretera de la Comunidad de Madrid', '2025-01-01', '2025-12-31', 'boletin', 'BOCM 171', '2025-07-19', 'https://www.bocm.es/boletin/CM_Orden_BOCM/2025/07/19/BOCM-20250719-3.PDF',
      'El convenio sigue en vigor hasta que otro lo sustituya (art. 2), y cada 1 de enero su tabla sube un 0,75 %, o lo que subió la vida el año anterior si fue menos. La tabla de 2026 no se ha encontrado publicada el 27/12/2026, así que esta acaba con 2025.',
      array['Falta la tabla de 2026: el convenio la sube cada 1 de enero, pero no se ha encontrado publicada.', 'Al año, un mozo ordinario pasa a especializado; a los dos, un auxiliar administrativo pasa a oficial de 2ª (adicional 3.ª): hay que cambiar la categoría.',
        'El boletín está publicado como imagen: las cifras se han leído dos veces de maneras distintas y coinciden, pero conviene repasarlas.'])
    returning id into v_id;
    perform public._lab_convenio_poner(v_id, jsonb_build_object(
      'importes', (
        with t(grupo, n, nombre, base, bienio, extra) as (values
          ('I', 1, 'Jefe/a superior', 1387.94, 42.24, 16.88), ('I', 2, 'Inspector/a principal', 1333.13, 42.24, 16.32), ('I', 3, 'Ingenieros/as y licenciados/as', 1345.75, 42.24, 16.45),
          ('I', 4, 'Ingenieros/as técnicos/as y auxiliares titulados', 1240.27, 38.70, 15.38), ('I', 5, 'A.T.S.', 1210.74, 38.70, 15.05),
          ('II', 1, 'Jefe/a de sección', 1274.05, 42.24, 15.72), ('II', 2, 'Jefe/a de negociado', 1261.34, 42.24, 15.59), ('II', 3, 'Jefe/a de tráfico de agencias de cargas completas', 1261.34, 42.24, 15.59), ('II', 4, 'Oficial/a de 1ª', 1240.27, 42.24, 15.37),
          ('II', 5, 'Oficial/a de 2ª', 1219.16, 38.70, 15.13), ('II', 6, 'Auxiliar administrativo/a', 1198.07, 38.70, 14.92),
          ('III', 1, 'Jefe/a de tráfico de primera', 1261.34, 42.24, 15.59), ('III', 2, 'Encargado/a general y jefe/a de tráfico de segunda', 1236.06, 42.24, 15.33), ('III', 3, 'Encargado/a de almacén', 1214.94, 38.70, 15.10), ('III', 4, 'Capataz', 1210.74, 38.70, 15.05),
          ('III', 5, 'Auxiliar de almacén basculero', 1198.07, 38.70, 14.94), ('III', 6, 'Factor', 1206.53, 38.70, 15.01), ('III', 7, 'Conductor/a mecánico/a', 40.24, 38.70, 15.04), ('III', 8, 'Conductor/a', 40.00, 38.70, 14.96),
          ('III', 9, 'Conductor/a de motocarros y furgonetas', 39.74, 38.70, 14.84), ('III', 10, 'Mozo/a especializado/a', 39.74, 38.70, 14.84), ('III', 11, 'Mozo/a ordinario/a', 39.26, 38.70, 14.70),
          ('IV', 1, 'Mozo/a de gestión de cargas completas', 40.19, 38.70, 15.00), ('IV', 2, 'Cobrador/a', 1182.48, 38.70, 14.74), ('IV', 3, 'Telefonista', 1182.48, 38.70, 14.74), ('IV', 4, 'Vigilante, portero/a, personal de limpieza', 1058.76, 31.51, 13.50),
          ('V', 1, 'Jefe/a de taller', 1282.49, 42.24, 15.80), ('V', 2, 'Contramaestre', 1244.46, 42.24, 15.40), ('V', 3, 'Encargado/a general', 1236.03, 42.24, 15.33), ('V', 4, 'Jefe/a de equipo', 40.14, 38.70, 14.99), ('V', 5, 'Oficial/a de 1ª', 39.85, 38.70, 14.91),
          ('V', 6, 'Oficial/a de 2ª', 39.73, 38.70, 14.84), ('V', 7, 'Oficial/a de 3ª', 39.43, 38.70, 14.75), ('V', 8, 'Mozo/a de taller (engrasador/a)', 39.26, 38.70, 14.70),
          ('VI', 1, 'Jefe/a de tráfico', 1244.46, 42.24, 15.40), ('VI', 2, 'Inspector/a visitador/a', 1231.82, 42.24, 15.27), ('VI', 3, 'Encargado/a de almacén', 1214.94, 38.70, 15.10), ('VI', 4, 'Capataz', 1210.74, 38.70, 15.05), ('VI', 5, 'Capitonista', 39.81, 38.70, 14.88),
          ('VI', 6, 'Mozo/a especializado/a', 39.73, 38.70, 14.84), ('VI', 7, 'Mozo/a', 39.26, 38.70, 14.70), ('VI', 8, 'Carpintero/a', 39.90, 38.70, 14.94), ('VI', 9, 'Conductor/a mecánico/a', 40.24, 38.70, 15.02), ('VI', 10, 'Conductor/a', 40.00, 38.70, 14.96),
          ('VI', 11, 'Conductor/a de motocarros y furgonetas', 39.74, 38.70, 14.84)),
        g(grupo, nombre) as (values ('I', 'Personal superior y técnico'), ('II', 'Administración'), ('III', 'Movimiento'), ('IV', 'Servicios auxiliares'), ('V', 'Taller'), ('VI', 'Mudanzas'))
        select jsonb_agg(jsonb_build_object('categoria', t.grupo || '-' || lpad(t.n::text, 2, '0'), 'nombre', t.nombre || ' (grupo ' || t.grupo || ')', 'grupo_profesional', t.grupo || ' · ' || g.nombre, 'concepto', c.concepto, 'concepto_nombre', c.nombre, 'importe', c.importe,
                 'unidad', c.unidad, 'cada_mes', c.cada_mes, 'pagina', 'págs. 57 y 58') order by g.grupo, t.n, c.concepto)
          from t join g on g.grupo = t.grupo cross join lateral (values
            ('salario_base', 'Salario base', t.base, case when t.base < 100 then 'dia' else 'mes' end, true), ('antiguedad', 'Bienio', t.bienio, 'mes', true), ('horas_extra', 'Hora extra', t.extra, 'hora', false)) c(concepto, nombre, importe, unidad, cada_mes))
        || jsonb_build_array(
          jsonb_build_object('categoria', '*', 'concepto', 'plus_convenio', 'concepto_nombre', 'Plus convenio', 'importe', 239.50, 'unidad', 'mes', 'pagina', 'pág. 58', 'duda', 'El plus convenio se reduce con las faltas de asistencia: aquí va entero.'),
          jsonb_build_object('categoria', '*', 'concepto', 'complemento_puesto', 'concepto_nombre', 'Plus de penosidad (cámaras de congelación)', 'importe', 100.79, 'unidad', 'mes', 'cada_mes', false, 'pagina', 'pág. 58',
            'duda', 'El plus de penosidad es de 100,79 € en la tabla y de 82,98 € en el artículo 11: hay que saber cuál vale.'),
          jsonb_build_object('categoria', '*', 'concepto', 'vale_comida', 'concepto_nombre', 'Ayuda de comida', 'importe', 12.63, 'unidad', 'unidad', 'cada_mes', false, 'pagina', 'pág. 58'),
          jsonb_build_object('categoria', '*', 'concepto', 'dieta_pernocta', 'concepto_nombre', 'Dieta en España y Portugal', 'importe', 49.52, 'unidad', 'unidad', 'cada_mes', false, 'pagina', 'pág. 58', 'duda', 'Las dietas nuevas valen desde el mes siguiente a la publicación, agosto de 2025, no desde enero (art. 14.2).'),
          jsonb_build_object('categoria', '*', 'concepto', 'dieta_pernocta_fuera', 'concepto_nombre', 'Dieta internacional', 'importe', 92.46, 'unidad', 'unidad', 'cada_mes', false, 'pagina', 'pág. 58')),
      'pagas', (select jsonb_agg(jsonb_build_object('nombre', p.nombre, 'conceptos', '["salario_base", "plus_convenio", "antiguedad"]'::jsonb, 'dias', 30, 'duda', case when p.n = 1 then 'El convenio no dice qué día se pagan las tres pagas ni desde cuándo se devengan (art. 7.1.e).' end) order by p.n)
                  from (values (1, 'Navidad'), (2, 'Julio'), (3, 'Beneficios')) p(n, nombre)),
      'reglas', jsonb_build_array(
        jsonb_build_object('clave', 'jornada', 'valor', '{"horas_anio": 1768, "dias_anio": 221, "horas_semana": 40, "horas_dia": 8}'::jsonb, 'articulo', 'arts. 8 y 12', 'texto', 'Con el día de permiso del artículo 12, quedan 1.760 horas de trabajo efectivo.'),
        jsonb_build_object('clave', 'antiguedad', 'valor', '{"tipo": "veces", "cuenta": null, "tramos": [{"anios": 2, "valor": 1}, {"anios": 4, "valor": 2}, {"anios": 9, "valor": 4}, {"anios": 14, "valor": 6}, {"anios": 19, "valor": 8}]}'::jsonb, 'articulo', 'art. 7.1.b',
          'texto', 'Dos bienios y hasta tres quinquenios; cada quinquenio vale dos bienios.', 'duda', 'El convenio no dice desde qué día se cobra un bienio o un quinquenio nuevo.'),
        jsonb_build_object('clave', 'complemento_it', 'valor', '{"sobre": ["salario_base", "antiguedad", "plus_convenio"], "tramos": [{"causa": "accidente", "desde_dia": 1, "pct": 100}, {"causa": "enfermedad", "desde_dia": 16, "pct": 100, "hasta_meses": 8}, {"causa": "hospitalizacion", "desde_dia": 1, "pct": 100}, {"causa": "cirugia_ambulatoria", "desde_dia": 1, "pct": 100}]}'::jsonb,
          'articulo', 'art. 15', 'pagina', 'págs. 48 y 49', 'texto', 'Las pagas extra no se reducen por los días de baja.'),
        jsonb_build_object('clave', 'vacaciones', 'valor', '{"dias": 23, "tipo": "laborables"}'::jsonb, 'articulo', 'art. 12', 'texto', '23 días laborables'),
        jsonb_build_object('clave', 'nocturnidad', 'valor', '{"tramos": [{"desde": "22:00", "hasta": "06:00", "pct": 20}]}'::jsonb, 'articulo', 'art. 10', 'texto', 'Sobre salario base, plus convenio y antigüedad de todo el año, entre las horas de la jornada anual.'),
        jsonb_build_object('clave', 'actualizacion', 'valor', '{"cada": "01-01", "pct": 0.75, "tope": "ipc_anterior"}'::jsonb, 'articulo', 'art. 2'),
        jsonb_build_object('clave', 'absorcion', 'texto', 'Se compensa y se absorbe en cómputo anual; quien cobraba más en conjunto lo conserva.', 'articulo', 'arts. 3 y 4'))));
  end if;
end $semilla$;

-- ═════════════════════════ 7 · Permisos ═════════════════════════
revoke all on function public._lab_convenio_horas_dia(uuid, text, date), public._lab_convenio_campos(jsonb), public._lab_convenio_de(uuid, uuid, uuid, text), public._lab_convenio_version_en(uuid, text, date), public._lab_convenio_filas(uuid), public._lab_convenio_tablas(uuid, text, text, date, date),
  public._lab_convenio_fecha(text), public._lab_convenio_mesdia(text, text), public._lab_convenio_cabecera(uuid, text), public._lab_convenio_de_cegid(uuid, text),
  public._lab_convenio_al_traer(), public._lab_convenio_poner(uuid, jsonb), public._lab_convenio_dudas(uuid), public._lab_convenio_raices(uuid, date),
  public._lab_convenio_anual(uuid, uuid) from public, anon, authenticated;
grant execute on function public._lab_convenio_horas_dia(uuid, text, date), public._lab_convenio_campos(jsonb), public._lab_convenio_de(uuid, uuid, uuid, text), public._lab_convenio_version_en(uuid, text, date), public._lab_convenio_filas(uuid), public._lab_convenio_tablas(uuid, text, text, date, date),
  public._lab_convenio_fecha(text), public._lab_convenio_mesdia(text, text), public._lab_convenio_cabecera(uuid, text), public._lab_convenio_de_cegid(uuid, text),
  public._lab_convenio_al_traer(), public._lab_convenio_poner(uuid, jsonb), public._lab_convenio_dudas(uuid), public._lab_convenio_raices(uuid, date),
  public._lab_convenio_anual(uuid, uuid) to service_role;
revoke all on function public.lab_convenio_copiar(uuid, text, date, numeric), public.lab_convenio_guardar(uuid, jsonb), public.lab_convenio_comparar(uuid), public.lab_convenio_activar(uuid, boolean),
  public.lab_convenio_quitar(uuid) from public, anon;
grant execute on function public.lab_convenio_copiar(uuid, text, date, numeric), public.lab_convenio_guardar(uuid, jsonb), public.lab_convenio_comparar(uuid), public.lab_convenio_activar(uuid, boolean),
  public.lab_convenio_quitar(uuid) to authenticated, service_role;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    perform public._acc_politica_poner(r.recurso) from public.conta_acceso_recurso r
      where r.tipo = 'tabla' and r.propia and r.recurso in ('lab_convenio_version', 'lab_convenio_importe', 'lab_convenio_paga', 'lab_convenio_regla');
  end if;
end $$;
