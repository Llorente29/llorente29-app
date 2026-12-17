-- supabase/migrations/20261217T1340_fd12a_obligaciones.sql
--
-- FD12a (17/12) · OBLIGACIONES FISCALES DEL CLIENTE DEL DESPACHO: el modelo de datos y el calendario de plazos.
-- Definición: docs/conta/crm/ficha_gestoria_definicion.md §4.9 (F5/F5b). La rejilla y el ciclo en pantalla son FD12b.
--
-- SOLO AÑADE (el analizador: «sigue»): tablas nuevas, sus filas de catálogo y funciones nuevas. No cambia ninguna
-- tabla, función ni fila que exista. Nada en el camino del pedido. Se puede pasar dos veces seguidas.
--
-- Lo que YA existía y se reutiliza, sin tocarlo (no se duplica):
--   · tax_holiday_year / tax_holiday (festivos del BOE por año y ámbito), tax_form_deadline (la regla de plazo de
--     cada modelo, con su norma) y conta_impuesto_plazo / conta_impuesto_habil / conta_impuesto_fin_periodo (I01a,
--     20261122T0100). Ese calendario es de la EMPRESA que lleva sus libros en Sumied (tax_obligation, tax_return).
--   · NO se añade nada a tax_form_deadline: el calendario de Impuestos de las empresas lista los modelos que tienen
--     regla ahí (conta_impuesto_calendario), y meter el 130 cambiaría esa pantalla. Lo que falta va en tablas propias.
--
-- Lo nuevo:
--   1. conta_crm_cliente_modelo: qué modelos presenta el despacho por un cliente (party), con su periodicidad, desde
--      y hasta, de dónde salió (a mano, del CRM, de Sumied) y quién y cuándo. Con account_id y RLS (regla 9).
--   2. conta_crm_cliente_modelo_periodo: el estado de cada periodo (pendiente, preparada, presentada, no procede),
--      con quién y cuándo, y el enlace opcional al trámite (conta_crm_registro, FD11) y a la renta
--      (conta_renta_declaracion: se enlaza, no se duplica). Sin fila = pendiente.
--   3. conta_crm_plazo_regla (catálogo global, sin account_id, se lee entero): las reglas de plazo que no están en
--      tax_form_deadline. Hoy, el 130 (RIRPF, art. 110.1).
--   4. conta_crm_plazo_aeat (catálogo global): fechas LEÍDAS en la sede de la AEAT, con su URL y el día de la
--      consulta. Mandan sobre la regla. La renta (100) solo se da así: su plazo lo fija cada año una orden
--      ministerial; un año sin fila sale «por confirmar», sin fecha (regla 5).
--   5. conta_crm_plazo(modelo, cadencia, ejercicio, periodo): el plazo de un periodo, con su estado
--      (confirmado / calculado / por_confirmar), la regla y la fuente. Presentación: el día de la regla y, si es
--      sábado, domingo o fiesta nacional (ámbito ES), el primer hábil siguiente; domiciliación como en I01a.
--   6. conta_crm_obligaciones_vencen(cuenta, clientes[], desde, días): lo que vence en la ventana y lo pendiente con
--      el plazo ya pasado (atrasada). conta_crm_obligaciones_cliente(cuenta, cliente, días) y
--      conta_crm_obligaciones_cartera(cuenta, responsable, días), con el ENGANCHE conta_crm_cartera_de(cuenta,
--      responsable): hoy, los clientes de los trámites que lleva esa persona; FD10 (responsables) la cambiará con la
--      misma firma (create or replace), sin tocar lo demás.
--   7. conta_crm_cliente_modelo_poner / _quitar y conta_crm_obligacion_marcar: las escrituras (security definer, con
--      _conta_crm_ficha_puedo de CRM24). El front solo lee las tablas.
--
-- Fechas: los días son fechas de calendario de Madrid; «hoy» es now() en Europe/Madrid (regla 4).
-- Prueba: supabase/staging/sql/20261217_fd12a_obligaciones_prueba.sql (ROLLBACK, datos inventados).
-- Vuelta atrás: supabase/vuelta-atras/20261217T1340_fd12a_obligaciones.down.sql

-- ── 3 · Reglas de plazo que faltan (catálogo global) ─────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_plazo_regla (
  form_code     text not null check (form_code ~ '^[0-9]{3}$'),
  cadence       text not null check (cadence in ('quarterly', 'monthly', 'annual', 'instalments_202')),
  period        text not null check (period ~ '^(\*|[1-4]T|0[1-9]|1[0-2]|0A|[1-3]P)$'),
  months_after  smallint not null check (months_after between 1 and 12),
  day           smallint check (day between 1 and 31),
  direct_debit  boolean not null,
  legal_ref     text not null check (btrim(legal_ref) <> ''),
  primary key (form_code, cadence, period)
);
comment on table public.conta_crm_plazo_regla is
  'FD12a. Reglas de plazo de los modelos que no están en tax_form_deadline (que es de las empresas con libros en Sumied y no se toca). Mismo formato: meses tras el último mes del periodo y día (null = último del mes). Catálogo global sin account_id: se lee entero.';

insert into public.conta_crm_plazo_regla (form_code, cadence, period, months_after, day, direct_debit, legal_ref) values
  ('130', 'quarterly', '*',  1, 20, true, 'RIRPF (RD 439/2007), art. 110.1: del 1 al 20 de abril, julio y octubre'),
  ('130', 'quarterly', '4T', 1, 30, true, 'RIRPF (RD 439/2007), art. 110.1: el cuarto trimestre, del 1 al 30 de enero')
on conflict (form_code, cadence, period) do nothing;

-- ── 4 · Fechas leídas en la sede de la AEAT (catálogo global) ─────────────────────────────────────────────────────
create table if not exists public.conta_crm_plazo_aeat (
  form_code      text not null check (form_code ~ '^[0-9]{3}$'),
  cadence        text not null check (cadence in ('quarterly', 'monthly', 'annual', 'instalments_202')),
  fiscal_year    int not null check (fiscal_year between 2000 and 2100),
  period         text not null check (period ~ '^([1-4]T|0[1-9]|1[0-2]|0A|[1-3]P)$'),
  starts_on      date,
  due_on         date not null,
  direct_debit_on date,
  source_url     text not null check (source_url ~ '^https://sede\.agenciatributaria\.gob\.es/'),
  quote          text not null check (btrim(quote) <> ''),
  consulted_on   date not null,
  primary key (form_code, cadence, fiscal_year, period),
  check (starts_on is null or starts_on <= due_on),
  check (direct_debit_on is null or direct_debit_on <= due_on)
);
comment on table public.conta_crm_plazo_aeat is
  'FD12a. Plazos leídos literalmente en la sede de la AEAT (URL, cita y día de la consulta). Mandan sobre la regla. La renta (100) solo tiene plazo por aquí: lo fija cada año una orden ministerial. Catálogo global sin account_id: se lee entero.';

insert into public.conta_crm_plazo_aeat (form_code, cadence, fiscal_year, period, starts_on, due_on, direct_debit_on, source_url, quote, consulted_on) values
  ('100', 'annual', 2025, '0A', '2026-04-08', '2026-06-30', '2026-06-25',
   'https://sede.agenciatributaria.gob.es/Sede/ayuda/calendario-contribuyente/calendario-contribuyente-2026/plazos-presentacion-autoliquidaciones-domiciliacion-bancaria.html',
   'Modelos 100, 151 y 714: «Hasta 30 de junio»; domiciliación «Hasta 25 de junio». Inicio: «8 de abril hasta el 30 de junio de 2026» (recuerde/fechas-campana-renta-patrimonio.html)', '2026-12-17'),
  ('130', 'quarterly', 2026, '1T', '2026-04-01', '2026-04-20', '2026-04-15',
   'https://sede.agenciatributaria.gob.es/Sede/ayuda/calendario-contribuyente/calendario-contribuyente-2026/plazos-presentacion-autoliquidaciones-domiciliacion-bancaria.html',
   'Modelos 130 y 131: «1T 26: 1 al 20 de abril»; domiciliación «1T 26: 1 al 15 de abril»', '2026-12-17'),
  ('130', 'quarterly', 2026, '2T', '2026-07-01', '2026-07-20', '2026-07-15',
   'https://sede.agenciatributaria.gob.es/Sede/ayuda/calendario-contribuyente/calendario-contribuyente-2026/plazos-presentacion-autoliquidaciones-domiciliacion-bancaria.html',
   'Modelos 130 y 131: «2T 26: 1 al 20 de julio»; domiciliación «2T 26: 1 al 15 de julio»', '2026-12-17'),
  ('130', 'quarterly', 2026, '3T', '2026-10-01', '2026-10-20', '2026-10-15',
   'https://sede.agenciatributaria.gob.es/Sede/ayuda/calendario-contribuyente/calendario-contribuyente-2026/plazos-presentacion-autoliquidaciones-domiciliacion-bancaria.html',
   'Modelos 130 y 131: «3T 26: 1 al 20 de octubre»; domiciliación «3T 26: 1 al 15 de octubre»', '2026-12-17'),
  ('130', 'quarterly', 2026, '4T', '2027-01-01', '2027-02-01', '2027-01-27',
   'https://sede.agenciatributaria.gob.es/Sede/ayuda/calendario-contribuyente/calendario-contribuyente-2027/plazos-presentacion-autoliquidaciones-domiciliacion-bancaria.html',
   'Modelos 130 y 131: «4T 26: 1 de enero al 1 de febrero»; domiciliación «4T 26: 1 al 27 de enero»', '2026-12-17')
on conflict (form_code, cadence, fiscal_year, period) do nothing;

-- ── 1 · Qué modelos presenta el despacho por cada cliente ─────────────────────────────────────────────────────────
create table if not exists public.conta_crm_cliente_modelo (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  -- El cliente (party). Sin clave ajena, como conta_crm_registro y conta_renta_declaracion: party es de «Migrar Cegid».
  party_id         uuid not null,
  form_code        text not null check (form_code in ('303', '390', '111', '115', '130', '180', '190', '200', '202', '347', '349', '100')),
  cadence          text not null check (cadence in ('quarterly', 'monthly', 'annual', 'instalments_202')),
  valid_from       date not null,
  valid_to         date,
  origen           text not null check (origen in ('manual', 'crm', 'sumied')),
  motivo           text,
  creado_por       uuid,
  creado_por_nombre text not null,
  creado_at        timestamptz not null default now(),
  quitado_por_nombre text,
  quitado_at       timestamptz,
  check (valid_to is null or valid_to >= valid_from),
  check ((valid_to is null) = (quitado_at is null))
);
create unique index if not exists conta_crm_cliente_modelo_vivo_uq
  on public.conta_crm_cliente_modelo (account_id, party_id, form_code) where valid_to is null;
create index if not exists conta_crm_cliente_modelo_party_idx on public.conta_crm_cliente_modelo (account_id, party_id);
comment on table public.conta_crm_cliente_modelo is
  'FD12a. Los modelos que el despacho presenta por un cliente (party): periodicidad, desde y hasta, origen y quién. Uno vivo por modelo (valid_to null). Se escribe con conta_crm_cliente_modelo_poner / _quitar.';

-- ── 2 · El estado de cada periodo ─────────────────────────────────────────────────────────────────────────────────
create table if not exists public.conta_crm_cliente_modelo_periodo (
  id               uuid primary key default gen_random_uuid(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  party_id         uuid not null,
  modelo_id        uuid not null references public.conta_crm_cliente_modelo(id) on delete cascade,
  form_code        text not null,
  ejercicio        int not null check (ejercicio between 2000 and 2100),
  periodo          text not null check (periodo ~ '^([1-4]T|0[1-9]|1[0-2]|0A|[1-3]P)$'),
  estado           text not null check (estado in ('pendiente', 'preparada', 'presentada', 'no_procede')),
  motivo           text,
  presentada_el    date,
  hecho_por        uuid,
  hecho_por_nombre text not null,
  hecho_at         timestamptz not null default now(),
  -- Enlaces opcionales: el trámite del CRM (FD11) y la renta (su propio módulo).
  registro_id      uuid references public.conta_crm_registro(id) on delete set null,
  renta_declaracion_id uuid references public.conta_renta_declaracion(id) on delete set null,
  unique (account_id, party_id, form_code, ejercicio, periodo),
  check (estado <> 'no_procede' or btrim(coalesce(motivo, '')) <> ''),
  check (estado = 'presentada' or presentada_el is null)
);
create index if not exists conta_crm_cliente_modelo_periodo_modelo_idx on public.conta_crm_cliente_modelo_periodo (modelo_id);
comment on table public.conta_crm_cliente_modelo_periodo is
  'FD12a. Estado de un modelo de un cliente en un periodo: pendiente, preparada, presentada (con su día) o no procede (con motivo), con quién y cuándo. Sin fila = pendiente. Se escribe con conta_crm_obligacion_marcar.';

-- ── RLS ───────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_crm_cliente_modelo enable row level security;
drop policy if exists conta_crm_cliente_modelo_ver on public.conta_crm_cliente_modelo;
create policy conta_crm_cliente_modelo_ver on public.conta_crm_cliente_modelo for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
alter table public.conta_crm_cliente_modelo_periodo enable row level security;
drop policy if exists conta_crm_cliente_modelo_periodo_ver on public.conta_crm_cliente_modelo_periodo;
create policy conta_crm_cliente_modelo_periodo_ver on public.conta_crm_cliente_modelo_periodo for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]));
revoke all on public.conta_crm_cliente_modelo, public.conta_crm_cliente_modelo_periodo from anon;
revoke insert, update, delete on public.conta_crm_cliente_modelo, public.conta_crm_cliente_modelo_periodo from authenticated;
grant select on public.conta_crm_cliente_modelo, public.conta_crm_cliente_modelo_periodo to authenticated;

-- Los catálogos globales: se leen enteros (regla 9), sin RLS de cuenta.
alter table public.conta_crm_plazo_regla enable row level security;
drop policy if exists conta_crm_plazo_regla_ver on public.conta_crm_plazo_regla;
create policy conta_crm_plazo_regla_ver on public.conta_crm_plazo_regla for select to authenticated using (true);
alter table public.conta_crm_plazo_aeat enable row level security;
drop policy if exists conta_crm_plazo_aeat_ver on public.conta_crm_plazo_aeat;
create policy conta_crm_plazo_aeat_ver on public.conta_crm_plazo_aeat for select to authenticated using (true);
revoke all on public.conta_crm_plazo_regla, public.conta_crm_plazo_aeat from anon;
revoke insert, update, delete on public.conta_crm_plazo_regla, public.conta_crm_plazo_aeat from authenticated;
grant select on public.conta_crm_plazo_regla, public.conta_crm_plazo_aeat to authenticated;

-- ── 5 · El plazo de un periodo ────────────────────────────────────────────────────────────────────────────────────
-- Solo por la regla (sin mirar las fechas leídas en la sede): la usa conta_crm_plazo y la prueba, que compara las dos.
create or replace function public._conta_crm_plazo_por_regla(p_modelo text, p_cadencia text, p_ejercicio int, p_periodo text)
returns table (presentacion date, domiciliacion date, regla text, provisional text)
language plpgsql stable set search_path = public as $$
declare
  r public.conta_crm_plazo_regla; v_fin smallint; v_mes date; v_dia date; v_p date; v_n int := 0;
  v_aeat constant text[] := array['ES', 'ES-MD'];
begin
  -- 1. Los modelos de tax_form_deadline: la función de I01a, con el calendario nacional (ámbito ES).
  if exists (select 1 from public.tax_form_deadline d where d.form_code = p_modelo and d.cadence = p_cadencia) then
    return query select x.presentacion, x.domiciliacion, x.regla, x.provisional
                   from public.conta_impuesto_plazo(p_modelo, p_cadencia, p_ejercicio, p_periodo, 'ES') x;
    return;
  end if;
  -- 2. Los de conta_crm_plazo_regla: el mismo cálculo que conta_impuesto_plazo.
  select * into r from public.conta_crm_plazo_regla d
   where d.form_code = p_modelo and d.cadence = p_cadencia and d.period in (p_periodo, '*')
   order by (d.period = p_periodo) desc limit 1;
  if r.form_code is null then
    raise exception 'No tengo la regla del plazo del % (%, periodo %): no se inventa.', p_modelo, p_cadencia, p_periodo using errcode = 'P0002';
  end if;
  v_fin := public.conta_impuesto_fin_periodo(p_cadencia, p_periodo);
  if v_fin is null then raise exception 'El periodo «%» no es de esa periodicidad.', p_periodo using errcode = '22023'; end if;
  v_mes := (make_date(p_ejercicio, v_fin, 1) + make_interval(months => r.months_after))::date;
  v_dia := case when r.day is null then (v_mes + interval '1 month - 1 day')::date
                else make_date(extract(year from v_mes)::int, extract(month from v_mes)::int, r.day) end;
  regla := r.legal_ref;
  presentacion := v_dia;
  while not public.conta_impuesto_habil(presentacion, array['ES']) loop presentacion := presentacion + 1; end loop;
  if r.direct_debit then
    v_p := v_dia;
    while not public.conta_impuesto_habil(v_p, v_aeat) loop v_p := v_p + 1; end loop;
    domiciliacion := v_p;
    while v_n < 3 loop
      if public.conta_impuesto_habil(domiciliacion, v_aeat) then v_n := v_n + 1; end if;
      domiciliacion := domiciliacion - 1;
    end loop;
    while not public.conta_impuesto_habil(domiciliacion, v_aeat) loop domiciliacion := domiciliacion - 1; end loop;
  end if;
  select string_agg(distinct y.year || ' (' || y.scope || '): ' || y.provisional_reason, ' · ') into provisional
    from public.tax_holiday_year y
   where y.provisional_reason is not null and y.scope = any (v_aeat)
     and y.year between extract(year from least(coalesce(domiciliacion, v_dia), v_dia))::int
                    and extract(year from greatest(presentacion, coalesce(v_p, presentacion)))::int;
  return next;
end $$;

create or replace function public.conta_crm_plazo(p_modelo text, p_cadencia text, p_ejercicio int, p_periodo text)
returns table (presentacion date, domiciliacion date, inicio date, estado text, regla text, fuente text)
language plpgsql stable set search_path = public as $$
declare a public.conta_crm_plazo_aeat; x record;
begin
  select * into a from public.conta_crm_plazo_aeat f
   where f.form_code = p_modelo and f.cadence = p_cadencia and f.fiscal_year = p_ejercicio and f.period = p_periodo;
  if a.form_code is not null then
    presentacion := a.due_on; domiciliacion := a.direct_debit_on; inicio := a.starts_on; estado := 'confirmado';
    regla := a.quote; fuente := a.source_url || ' (consultado el ' || to_char(a.consulted_on, 'DD/MM/YYYY') || ')';
    return next; return;
  end if;
  begin
    select * into x from public._conta_crm_plazo_por_regla(p_modelo, p_cadencia, p_ejercicio, p_periodo);
    presentacion := x.presentacion; domiciliacion := x.domiciliacion; estado := 'calculado'; regla := x.regla;
    fuente := case when x.provisional is null then 'Regla de la norma y festivos nacionales del BOE'
                   else 'Regla de la norma; festivos provisionales: ' || x.provisional end;
  exception when others then
    -- Sin regla, sin festivos del año o un periodo raro: sin fecha y diciendo por qué (regla 5).
    presentacion := null; domiciliacion := null; estado := 'por_confirmar'; regla := sqlerrm; fuente := null;
  end;
  return next;
end $$;
comment on function public.conta_crm_plazo(text, text, int, text) is
  'FD12a. Plazo de un modelo y periodo para un cliente del despacho: confirmado (leído en la sede, conta_crm_plazo_aeat), calculado (regla y festivos nacionales; sábado, domingo o festivo pasa al primer hábil) o por_confirmar (sin fecha, con el motivo en regla).';

-- Los periodos de una periodicidad, en orden.
create or replace function public._conta_crm_periodos(p_cadencia text) returns setof text
language sql immutable set search_path = public as $$
  select unnest(case p_cadencia
    when 'quarterly' then array['1T', '2T', '3T', '4T']
    when 'monthly' then array['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12']
    when 'annual' then array['0A']
    when 'instalments_202' then array['1P', '2P', '3P'] end)
$$;

-- ── 6 · Qué vence ─────────────────────────────────────────────────────────────────────────────────────────────────
-- Para cada modelo vivo de esos clientes, los periodos de los ejercicios desde el año anterior a «desde» hasta el del
-- final de la ventana: los que vencen dentro de [desde, desde + días] y los que siguen pendientes con el plazo pasado
-- (atrasada) desde que el modelo está apuntado. Los «por confirmar» (sin fecha) salen si el periodo acaba en la ventana
-- o en los seis meses antes: sin fecha no se sabe si vence, y se dice en vez de callarlo (reglas 5 y 7).
-- Lee con los permisos de quien llama (RLS de las tablas).
create or replace function public.conta_crm_obligaciones_vencen(p_cuenta uuid, p_parties uuid[], p_desde date default null, p_dias int default 30)
returns table (party_id uuid, modelo_id uuid, form_code text, cadence text, ejercicio int, periodo text,
               presentacion date, domiciliacion date, inicio date, estado_plazo text, regla text, fuente text,
               estado text, motivo text, hecho_por_nombre text, hecho_at timestamptz, registro_id uuid,
               dias int, atrasada boolean)
language sql stable set search_path = public as $$
  with v as (select coalesce(p_desde, (now() at time zone 'Europe/Madrid')::date) as desde, greatest(coalesce(p_dias, 30), 0) as dias),
  m as (
    select cm.* from public.conta_crm_cliente_modelo cm
     where cm.account_id = p_cuenta and cm.party_id = any (p_parties) and cm.valid_to is null
  ),
  g as (
    select m.id, m.party_id, m.form_code, m.cadence, m.valid_from, e.ejercicio, per.periodo
      from m cross join v
      cross join lateral generate_series(extract(year from v.desde)::int - 1, extract(year from v.desde + v.dias)::int) e(ejercicio)
      cross join lateral public._conta_crm_periodos(m.cadence) per(periodo)
     -- El periodo acaba después de que el modelo empezara a contar.
     where (make_date(e.ejercicio, public.conta_impuesto_fin_periodo(m.cadence, per.periodo), 1) + interval '1 month - 1 day')::date >= m.valid_from
  )
  select g.party_id, g.id, g.form_code, g.cadence, g.ejercicio, g.periodo,
         p.presentacion, p.domiciliacion, p.inicio, p.estado, p.regla, p.fuente,
         coalesce(s.estado, 'pendiente'), s.motivo, s.hecho_por_nombre, s.hecho_at, s.registro_id,
         (p.presentacion - v.desde)::int,
         p.presentacion < v.desde and coalesce(s.estado, 'pendiente') in ('pendiente', 'preparada')
    from g cross join v
    cross join lateral public.conta_crm_plazo(g.form_code, g.cadence, g.ejercicio, g.periodo) p
    left join public.conta_crm_cliente_modelo_periodo s
      on s.account_id = p_cuenta and s.party_id = g.party_id and s.form_code = g.form_code and s.ejercicio = g.ejercicio and s.periodo = g.periodo
   where (p.presentacion between v.desde and v.desde + v.dias)
      or (p.presentacion < v.desde and coalesce(s.estado, 'pendiente') in ('pendiente', 'preparada'))
      -- Sin fecha (por confirmar): si el periodo acaba dentro de la ventana o en los seis meses antes, y no está hecho.
      or (p.presentacion is null and coalesce(s.estado, 'pendiente') in ('pendiente', 'preparada')
          and (make_date(g.ejercicio, public.conta_impuesto_fin_periodo(g.cadence, g.periodo), 1) + interval '1 month - 1 day')::date
              between v.desde - interval '6 months' and v.desde + v.dias)
   order by p.presentacion nulls last, g.form_code, g.ejercicio, g.periodo
$$;
comment on function public.conta_crm_obligaciones_vencen(uuid, uuid[], date, int) is
  'FD12a. Lo que vence a esos clientes entre «desde» (hoy en Madrid si null) y «desde + días», y lo pendiente con el plazo pasado (atrasada). Lo que no tiene fecha confirmada sale con estado_plazo por_confirmar.';

create or replace function public.conta_crm_obligaciones_cliente(p_cuenta uuid, p_party uuid, p_dias int default 30, p_desde date default null)
returns table (party_id uuid, modelo_id uuid, form_code text, cadence text, ejercicio int, periodo text,
               presentacion date, domiciliacion date, inicio date, estado_plazo text, regla text, fuente text,
               estado text, motivo text, hecho_por_nombre text, hecho_at timestamptz, registro_id uuid,
               dias int, atrasada boolean)
language sql stable set search_path = public as $$
  select * from public.conta_crm_obligaciones_vencen(p_cuenta, array[p_party], p_desde, p_dias)
$$;

-- ENGANCHE para FD10 (responsables): la cartera de una persona. Hoy, los clientes de los trámites abiertos o cerrados
-- que tiene asignados en el CRM (conta_crm_registro.responsable_id). FD10 la cambia con la misma firma.
create or replace function public.conta_crm_cartera_de(p_cuenta uuid, p_responsable uuid) returns setof uuid
language sql stable set search_path = public as $$
  select distinct r.party_id from public.conta_crm_registro r
   where r.account_id = p_cuenta and r.responsable_id = p_responsable and r.party_id is not null
$$;
comment on function public.conta_crm_cartera_de(uuid, uuid) is
  'FD12a · ENGANCHE de FD10. Los clientes de la cartera de un responsable. Provisional: los de sus trámites en el CRM. FD10 la sustituye con la misma firma (create or replace).';

create or replace function public.conta_crm_obligaciones_cartera(p_cuenta uuid, p_responsable uuid, p_dias int default 30, p_desde date default null)
returns table (party_id uuid, modelo_id uuid, form_code text, cadence text, ejercicio int, periodo text,
               presentacion date, domiciliacion date, inicio date, estado_plazo text, regla text, fuente text,
               estado text, motivo text, hecho_por_nombre text, hecho_at timestamptz, registro_id uuid,
               dias int, atrasada boolean)
language sql stable set search_path = public as $$
  select * from public.conta_crm_obligaciones_vencen(p_cuenta, array(select public.conta_crm_cartera_de(p_cuenta, p_responsable)), p_desde, p_dias)
$$;

-- ── 7 · Escrituras ────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_crm_cliente_modelo_poner(p_cuenta uuid, p_party uuid, p_modelo text, p_cadencia text,
                                                                 p_desde date default null, p_origen text default 'manual', p_motivo text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_vivo public.conta_crm_cliente_modelo;
begin
  perform public._conta_crm_ficha_puedo(p_cuenta, p_party);
  if not exists (select 1 from public.tax_form_deadline d where d.form_code = p_modelo and d.cadence = p_cadencia)
     and not exists (select 1 from public.conta_crm_plazo_regla d where d.form_code = p_modelo and d.cadence = p_cadencia)
     and not exists (select 1 from public.conta_crm_plazo_aeat d where d.form_code = p_modelo and d.cadence = p_cadencia) then
    raise exception 'No tengo el plazo del % con esa periodicidad: no se apunta.', p_modelo using errcode = '22023';
  end if;
  select * into v_vivo from public.conta_crm_cliente_modelo
   where account_id = p_cuenta and party_id = p_party and form_code = p_modelo and valid_to is null for update;
  if v_vivo.id is not null then
    if v_vivo.cadence = p_cadencia then return v_vivo.id; end if;
    -- Cambia la periodicidad: se cierra el de antes y se abre otro.
    update public.conta_crm_cliente_modelo
       set valid_to = greatest(v_vivo.valid_from, coalesce(p_desde, (now() at time zone 'Europe/Madrid')::date) - 1),
           quitado_por_nombre = public._conta_crm_persona_nombre(p_cuenta, auth.uid()), quitado_at = now()
     where id = v_vivo.id;
  end if;
  insert into public.conta_crm_cliente_modelo (account_id, party_id, form_code, cadence, valid_from, origen, motivo, creado_por, creado_por_nombre)
  values (p_cuenta, p_party, p_modelo, p_cadencia, coalesce(p_desde, make_date(extract(year from now() at time zone 'Europe/Madrid')::int, 1, 1)),
          p_origen, nullif(btrim(coalesce(p_motivo, '')), ''), auth.uid(), public._conta_crm_persona_nombre(p_cuenta, auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.conta_crm_cliente_modelo_quitar(p_cuenta uuid, p_id uuid, p_hasta date default null, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v public.conta_crm_cliente_modelo;
begin
  select * into v from public.conta_crm_cliente_modelo where id = p_id and account_id = p_cuenta;
  if v.id is null then raise exception 'Ese modelo no está apuntado en este cliente.' using errcode = 'P0002'; end if;
  perform public._conta_crm_ficha_puedo(p_cuenta, v.party_id);
  if v.valid_to is not null then return; end if;
  update public.conta_crm_cliente_modelo
     set valid_to = greatest(v.valid_from, coalesce(p_hasta, (now() at time zone 'Europe/Madrid')::date)),
         quitado_por_nombre = public._conta_crm_persona_nombre(p_cuenta, auth.uid()), quitado_at = now(),
         motivo = coalesce(nullif(btrim(coalesce(p_motivo, '')), ''), motivo)
   where id = v.id;
end $$;

create or replace function public.conta_crm_obligacion_marcar(p_cuenta uuid, p_party uuid, p_modelo text, p_ejercicio int, p_periodo text,
                                                              p_estado text, p_motivo text default null, p_presentada_el date default null,
                                                              p_registro uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_m public.conta_crm_cliente_modelo; v_id uuid;
begin
  perform public._conta_crm_ficha_puedo(p_cuenta, p_party);
  if p_estado not in ('pendiente', 'preparada', 'presentada', 'no_procede') then
    raise exception 'El estado es pendiente, preparada, presentada o no_procede.' using errcode = '22023';
  end if;
  select * into v_m from public.conta_crm_cliente_modelo
   where account_id = p_cuenta and party_id = p_party and form_code = p_modelo and valid_to is null;
  if v_m.id is null then raise exception 'El % no está apuntado en este cliente.', p_modelo using errcode = 'P0002'; end if;
  if p_periodo not in (select public._conta_crm_periodos(v_m.cadence)) then
    raise exception 'El periodo «%» no es de un % con esa periodicidad.', p_periodo, p_modelo using errcode = '22023';
  end if;
  if p_registro is not null and not exists (select 1 from public.conta_crm_registro where id = p_registro and account_id = p_cuenta) then
    raise exception 'Ese trámite no es de esta cuenta.' using errcode = 'P0002';
  end if;
  insert into public.conta_crm_cliente_modelo_periodo as t (account_id, party_id, modelo_id, form_code, ejercicio, periodo, estado, motivo,
                                                             presentada_el, hecho_por, hecho_por_nombre, registro_id)
  values (p_cuenta, p_party, v_m.id, p_modelo, p_ejercicio, p_periodo, p_estado, nullif(btrim(coalesce(p_motivo, '')), ''),
          case when p_estado = 'presentada' then coalesce(p_presentada_el, (now() at time zone 'Europe/Madrid')::date) end,
          auth.uid(), public._conta_crm_persona_nombre(p_cuenta, auth.uid()), p_registro)
  on conflict (account_id, party_id, form_code, ejercicio, periodo) do update
     set modelo_id = excluded.modelo_id, estado = excluded.estado, motivo = excluded.motivo, presentada_el = excluded.presentada_el,
         hecho_por = excluded.hecho_por, hecho_por_nombre = excluded.hecho_por_nombre, hecho_at = now(),
         registro_id = coalesce(excluded.registro_id, t.registro_id)
  returning id into v_id;
  return v_id;
end $$;

-- ── Permisos ──────────────────────────────────────────────────────────────────────────────────────────────────────
revoke all on function public._conta_crm_plazo_por_regla(text, text, int, text) from public, anon;
revoke all on function public.conta_crm_plazo(text, text, int, text) from public, anon;
revoke all on function public._conta_crm_periodos(text) from public, anon;
revoke all on function public.conta_crm_obligaciones_vencen(uuid, uuid[], date, int) from public, anon;
revoke all on function public.conta_crm_obligaciones_cliente(uuid, uuid, int, date) from public, anon;
revoke all on function public.conta_crm_cartera_de(uuid, uuid) from public, anon;
revoke all on function public.conta_crm_obligaciones_cartera(uuid, uuid, int, date) from public, anon;
revoke all on function public.conta_crm_cliente_modelo_poner(uuid, uuid, text, text, date, text, text) from public, anon;
revoke all on function public.conta_crm_cliente_modelo_quitar(uuid, uuid, date, text) from public, anon;
revoke all on function public.conta_crm_obligacion_marcar(uuid, uuid, text, int, text, text, text, date, uuid) from public, anon;
grant execute on function public._conta_crm_plazo_por_regla(text, text, int, text) to authenticated, service_role;
grant execute on function public.conta_crm_plazo(text, text, int, text) to authenticated, service_role;
grant execute on function public._conta_crm_periodos(text) to authenticated, service_role;
grant execute on function public.conta_crm_obligaciones_vencen(uuid, uuid[], date, int) to authenticated, service_role;
grant execute on function public.conta_crm_obligaciones_cliente(uuid, uuid, int, date) to authenticated, service_role;
grant execute on function public.conta_crm_cartera_de(uuid, uuid) to authenticated, service_role;
grant execute on function public.conta_crm_obligaciones_cartera(uuid, uuid, int, date) to authenticated, service_role;
grant execute on function public.conta_crm_cliente_modelo_poner(uuid, uuid, text, text, date, text, text) to authenticated, service_role;
grant execute on function public.conta_crm_cliente_modelo_quitar(uuid, uuid, date, text) to authenticated, service_role;
grant execute on function public.conta_crm_obligacion_marcar(uuid, uuid, text, int, text, text, text, date, uuid) to authenticated, service_role;
