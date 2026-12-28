-- NOM2c · LABORAL · calcular y guardar las nóminas de un mes de una empresa (spec: /mnt/project-files/laboral/NOM_especificacion.md).
--
--   · SOLO AÑADE: lab_actividad, nom_empresa, nom_mes, nom_recibo, nom_linea y nom_cuota, sus funciones y una fila en conta_acceso_regla (lo que empieza por «nom_» es
--     de Laboral). No cambia ninguna tabla, función ni fila que ya exista. Folvy, igual: solo vale en cuentas con marca.
--   · ES DE PRUEBA. Las nóminas las sigue haciendo Cegid: de aquí no sale nada hacia payroll_cost, la contabilidad, el portal, los modelos ni las cuotas.
--     nom_empresa.oficial_desde es el interruptor de cada empresa: nace vacío y ninguna función lo escribe.
--
-- Quién hace qué:
--   · El cálculo está en un solo sitio, supabase/functions/_shared/nomina. Lo llama la función conta-nomina-calcular, que lee con _nom_entrada y guarda con
--     _nom_guardar: las dos, solo para el servidor. La pantalla nunca manda un resultado.
--   · _nom_guardar no se fía: comprueba que las líneas, las cuotas y la retención suman los totales.
--   · nom_mes_ver compara lo que entró en cada recibo con lo que hay ahora, por partes, y dice qué ha cambiado.
--   · nom_mes_estado: borrador → revisado → aprobado → cerrado. Solo se recalcula en borrador, y de aprobado no se vuelve.
-- Vuelta atrás: supabase/vuelta-atras/20261227T1700_a02t34_nom2c_mes.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_concepto_resolver(uuid,date)') is null or to_regprocedure('public.lab_regla_en(date)') is null
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'lab_contrato_condicion' and column_name = 'pagas_prorrateadas') then
    raise exception 'NOM2c necesita antes ALT1a, ALT1b, NOM1a y NOM1b.';
  end if;
end $$;

-- ═════════════════════════ 1 · Las tablas ═════════════════════════
create table if not exists public.lab_actividad (
  id                uuid primary key default gen_random_uuid(),
  account_id        uuid not null references public.accounts(id) on delete cascade,
  company_id        uuid not null references public.company(id) on delete cascade,
  cuenta_cotizacion text not null check (cuenta_cotizacion ~ '^([0-9]{11}|[0-9]{15})$'),
  version           text not null check (version in ('2009', '2025')),
  codigo            text not null check (codigo ~ '^[0-9]{4}$'),
  desde             date not null,
  guardado_por      uuid,
  guardado_at       timestamptz not null default now(),
  unique (company_id, cuenta_cotizacion, version, desde)
);
comment on table public.lab_actividad is 'NOM2c (27/12/2026). Con qué actividad cotiza cada cuenta de cotización por accidentes de trabajo, con fecha. No es company_activity, que es la actividad fiscal. Se escribe con lab_actividad_guardar.';
comment on column public.lab_actividad.version is 'La clasificación: CNAE-2009 para los meses hasta 2025 y CNAE-2025 desde 2026.';
comment on column public.lab_actividad.cuenta_cotizacion is 'Solo cifras: 11 en el régimen general; en otro, 15, con el régimen delante (_nom_cuenta).';

create table if not exists public.nom_empresa (
  company_id    uuid primary key references public.company(id) on delete cascade,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  oficial_desde date check (oficial_desde is null or extract(day from oficial_desde) = 1),
  nota          text,
  puesto_at     timestamptz not null default now()
);
comment on table public.nom_empresa is 'NOM2c (27/12/2026). El interruptor de cada empresa: desde qué mes valen sus nóminas de Sumied. Sin fila o vacío, son de prueba y las hace Cegid. Lo enciende solo Julio, tras tres meses iguales: ninguna función lo escribe.';

create table if not exists public.nom_mes (
  id            uuid primary key default gen_random_uuid(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  company_id    uuid not null references public.company(id) on delete cascade,
  anio          smallint not null check (anio between 2023 and 2100),
  mes           smallint not null check (mes between 1 and 12),
  estado        text not null default 'borrador' check (estado in ('borrador', 'revisado', 'aprobado', 'cerrado')),
  calculado_por uuid, calculado_at timestamptz,
  revisado_por  uuid, revisado_at  timestamptz,
  aprobado_por  uuid, aprobado_at  timestamptz,
  cerrado_por   uuid, cerrado_at   timestamptz,
  unique (company_id, anio, mes)
);
comment on table public.nom_mes is 'NOM2c (27/12/2026). Las nóminas de una empresa en un mes. Cambia de estado con nom_mes_estado y se lee con nom_mes_ver.';

create table if not exists public.nom_recibo (
  id              uuid primary key default gen_random_uuid(),
  mes_id          uuid not null references public.nom_mes(id) on delete cascade,
  account_id      uuid not null references public.accounts(id) on delete cascade,
  company_id      uuid not null references public.company(id) on delete cascade,
  employee_id     uuid not null references public.employees(id) on delete cascade,
  contrato_id     uuid references public.lab_contrato(id) on delete cascade,
  numero          smallint not null default 1 check (numero >= 1),
  tipo            text not null default 'mensual' check (tipo in ('mensual')),
  calculado       boolean not null,
  motivos         text[] not null default '{}',
  avisos          text[] not null default '{}',
  provisional     boolean not null default false,
  dias            smallint,
  devengado       numeric(12,2),
  base_comunes    numeric(12,2),
  base_accidentes numeric(12,2),
  base_irpf       numeric(12,2),
  ss_trabajador   numeric(12,2),
  irpf            numeric(12,2),
  especie         numeric(12,2),
  descuentos      numeric(12,2),
  liquido         numeric(12,2),
  ss_empresa      numeric(12,2),
  pago_delegado   numeric(12,2),
  coste           numeric(12,2),
  detalle         jsonb not null default '{}',
  motor           text not null,
  entrada         jsonb not null,
  huellas         jsonb not null,
  reglas          jsonb not null default '[]',
  conceptos       jsonb not null default '{}',
  calculado_por   uuid,
  calculado_at    timestamptz not null default now(),
  -- O está entero o no está: una nómina sin calcular dice por qué y no lleva ninguna cifra.
  constraint nom_recibo_entero check (case when calculado
    then num_nonnulls(dias, devengado, base_comunes, base_accidentes, base_irpf, ss_trabajador, irpf, especie, descuentos, liquido, ss_empresa, pago_delegado, coste) = 13 and motivos = '{}'
    else num_nonnulls(dias, devengado, base_comunes, base_accidentes, base_irpf, ss_trabajador, irpf, especie, descuentos, liquido, ss_empresa, pago_delegado, coste) = 0 and motivos <> '{}' end),
  constraint nom_recibo_provisional check (provisional = (calculado and avisos <> '{}')),
  constraint nom_recibo_liquido check (liquido = devengado - ss_trabajador - irpf - especie - descuentos),
  constraint nom_recibo_coste check (coste = devengado + ss_empresa - pago_delegado)
);
create unique index if not exists nom_recibo_uno on public.nom_recibo (mes_id, employee_id, coalesce(contrato_id, '00000000-0000-0000-0000-000000000000'::uuid), numero);
create index if not exists nom_recibo_persona on public.nom_recibo (employee_id);
create index if not exists nom_recibo_contrato on public.nom_recibo (contrato_id);
comment on table public.nom_recibo is 'NOM2c (27/12/2026). El recibo de una persona por un contrato en un mes. Los importes, en euros. Si no se ha podido calcular, calculado = false y motivos dice por qué.';
comment on column public.nom_recibo.avisos is 'Lo que ha quedado a medias. Con algún aviso el recibo es provisional y el mes no se puede aprobar.';
comment on column public.nom_recibo.entrada is 'Lo que entró en el cálculo, tal como estaba: ficha, contrato, condiciones, salario, ausencias, actividad, retención, convenio y festivos.';
comment on column public.nom_recibo.huellas is 'Una huella por cada parte de entrada: si la de ahora es otra, hay que recalcular, y se sabe por qué.';
comment on column public.nom_recibo.reglas is 'Los valores de la ley que ha usado (clave, ambito, valor, estado).';
comment on column public.nom_recibo.conceptos is 'Los conceptos que ha usado, con la huella de cómo estaban ese día.';
comment on column public.nom_recibo.detalle is 'Tramos del mes, trozos de las bases (con su mínima o su máxima) y retenciones, con su cuenta.';

create table if not exists public.nom_linea (
  recibo_id       uuid not null references public.nom_recibo(id) on delete cascade,
  orden           smallint not null,
  account_id      uuid not null references public.accounts(id) on delete cascade,
  company_id      uuid not null references public.company(id) on delete cascade,
  codigo          text not null,
  nombre          text not null,
  clase           text not null,
  importe         numeric(12,2) not null,
  explicacion     text not null,
  cra             text,
  cuenta_contable text,
  primary key (recibo_id, orden)
);
comment on table public.nom_linea is 'NOM2c (27/12/2026). Lo que cobra y lo que se le descuenta (clase = deduccion, en positivo). explicacion: de dónde sale, «1.200,00 × 18 / 30».';

create table if not exists public.nom_cuota (
  recibo_id    uuid not null references public.nom_recibo(id) on delete cascade,
  orden        smallint not null,
  account_id   uuid not null references public.accounts(id) on delete cascade,
  company_id   uuid not null references public.company(id) on delete cascade,
  contingencia text not null,
  paga         text not null check (paga in ('trabajador', 'empresa')),
  base         numeric(12,2) not null,
  tipo_pct     numeric(6,2),
  importe      numeric(12,2) not null,
  explicacion  text not null,
  primary key (recibo_id, orden)
);
comment on table public.nom_cuota is 'NOM2c (27/12/2026). La cotización del recibo: una fila por contingencia y por quien la paga.';

-- ═════════════════════════ 2 · Quién puede ═════════════════════════
-- En la cuenta abierta y con marca: administrador sin límites, o Laboral con ese nivel en esa empresa. Para ver, también quien tiene lab_permiso.
create or replace function public._nom_puede(p_account uuid, p_company uuid, p_nivel int) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_account = public._cuenta_activa()
     and exists (select 1 from public.accounts a where a.id = p_account and a.product_brand is not null)
     and ((public._acc_libre() and (public.current_user_is_admin_of(p_account) or (p_nivel <= 1 and public.current_user_ve_laboral(p_account))))
          or public._lab_puede(p_account, p_company, p_nivel)), false)
$$;
-- Para la función del servidor, con la sesión de quien llama: la cuenta de esa empresa si puede calcular sus nóminas, o nulo.
create or replace function public.nom_puedo_calcular(p_company uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select c.account_id from public.company c where c.id = p_company and public._nom_puede(c.account_id, c.id, 2)
$$;

do $$
declare t text;
begin
  foreach t in array array['lab_actividad', 'nom_empresa', 'nom_mes', 'nom_recibo', 'nom_linea', 'nom_cuota'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_leer', t);
    execute format('create policy %I on public.%I for select to authenticated using (public._nom_puede(account_id, company_id, 1))', t || '_leer', t);
  end loop;
end $$;

-- ═════════════════════════ 3 · Lo aprobado no se pisa ═════════════════════════
create or replace function public._nom_solo_borrador() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_meses uuid[];
begin
  if tg_table_name = 'nom_recibo' then v_meses := array[case when tg_op <> 'INSERT' then old.mes_id end, case when tg_op <> 'DELETE' then new.mes_id end];
  else v_meses := array(select x.mes_id from public.nom_recibo x where x.id in (case when tg_op <> 'INSERT' then old.recibo_id end, case when tg_op <> 'DELETE' then new.recibo_id end)); end if;
  -- Si se está borrando el mes entero, su fila ya no está: lo ha dejado pasar _nom_mes_estado_ok.
  if exists (select 1 from public.nom_mes m where m.id = any (v_meses) and m.estado <> 'borrador') then
    raise exception 'NOMINA_NO_BORRADOR' using errcode = '55000', hint = 'Las nóminas de ese mes ya están revisadas o aprobadas.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create or replace function public._nom_mes_estado_ok() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.estado in ('aprobado', 'cerrado') then raise exception 'NOMINA_APROBADA' using errcode = '55000', hint = 'Las nóminas de ese mes están aprobadas: no se borran.'; end if;
    return old;
  end if;
  if (new.account_id, new.company_id, new.anio, new.mes) is distinct from (old.account_id, old.company_id, old.anio, old.mes)
     or (old.estado <> new.estado and (old.estado, new.estado) not in (('borrador', 'revisado'), ('revisado', 'borrador'), ('revisado', 'aprobado'), ('aprobado', 'cerrado'))) then
    raise exception 'ESTADO_NO_VALIDO' using errcode = '55000', hint = format('De %s no se pasa a %s.', old.estado, new.estado);
  end if;
  return new;
end $$;
drop trigger if exists trg_nom_mes_estado on public.nom_mes;
create trigger trg_nom_mes_estado before update or delete on public.nom_mes for each row execute function public._nom_mes_estado_ok();
drop trigger if exists trg_nom_borrador on public.nom_recibo;
create trigger trg_nom_borrador before insert or update or delete on public.nom_recibo for each row execute function public._nom_solo_borrador();
drop trigger if exists trg_nom_borrador on public.nom_linea;
create trigger trg_nom_borrador before insert or update or delete on public.nom_linea for each row execute function public._nom_solo_borrador();
drop trigger if exists trg_nom_borrador on public.nom_cuota;
create trigger trg_nom_borrador before insert or update or delete on public.nom_cuota for each row execute function public._nom_solo_borrador();

-- ═════════════════════════ 4 · La actividad de cada cuenta de cotización ═════════════════════════
-- Solo cifras y, si es del régimen general (0111), sin el régimen delante. Nulo si no tiene 11 ni 15.
create or replace function public._nom_cuenta(p_texto text) returns text
language sql immutable set search_path = public as $$
  select case when length(d) = 11 then d when length(d) = 15 then case when d like '0111%' then substr(d, 5) else d end end
    from (select regexp_replace(coalesce(p_texto, ''), '\D', '', 'g') as d) x
$$;
-- p_codigo nulo o vacío quita la de esa fecha. Devuelve {ok:true} o {ok:false, faltan:[{campo, mensaje}]}.
create or replace function public.lab_actividad_guardar(p_company uuid, p_cuenta text, p_version text, p_codigo text, p_desde date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid := public.nom_puedo_calcular(p_company);
  v_cuenta text := public._nom_cuenta(p_cuenta);
  v_codigo text := nullif(regexp_replace(coalesce(p_codigo, ''), '[.\s]', '', 'g'), '');
  -- La de 2025 se usa desde 2026; la de 2009, desde siempre.
  v_desde date := coalesce(p_desde, case when p_version = '2025' then date '2026-01-01' else date '2009-01-01' end);
  v_faltan jsonb := '[]'; v_antes jsonb; v_despues jsonb;
begin
  if v_acc is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if v_cuenta is null then v_faltan := v_faltan || jsonb_build_object('campo', 'cuenta', 'mensaje', 'La cuenta de cotización tiene 11 cifras, o 15 con el régimen delante.'); end if;
  if p_version is null or p_version not in ('2009', '2025') then v_faltan := v_faltan || jsonb_build_object('campo', 'version', 'mensaje', 'La clasificación es la de 2009 o la de 2025.');
  elsif v_codigo is not null and v_codigo !~ '^[0-9]{4}$' then v_faltan := v_faltan || jsonb_build_object('campo', 'codigo', 'mensaje', 'El código de actividad tiene cuatro cifras.');
  elsif v_codigo is not null and not exists (select 1 from public.lab_regla r where r.clave = 'accidentes' and r.ambito ->> 'cnae_version' = p_version
                                             and r.ambito ->> 'cnae' in (v_codigo, left(v_codigo, 3), left(v_codigo, 2))) then
    v_faltan := v_faltan || jsonb_build_object('campo', 'codigo', 'mensaje', format('El %s no está en la tarifa de accidentes con la clasificación de %s.', v_codigo, p_version));
  end if;
  if v_desde not between date '2009-01-01' and date '2100-12-31' then v_faltan := v_faltan || jsonb_build_object('campo', 'desde', 'mensaje', 'Esa fecha no es válida.'); end if;
  if v_faltan <> '[]' then return jsonb_build_object('ok', false, 'faltan', v_faltan); end if;

  v_antes := (select to_jsonb(a) from public.lab_actividad a where a.company_id = p_company and a.cuenta_cotizacion = v_cuenta and a.version = p_version and a.desde = v_desde for update);
  if v_codigo is null then
    delete from public.lab_actividad a where a.company_id = p_company and a.cuenta_cotizacion = v_cuenta and a.version = p_version and a.desde = v_desde;
  else
    insert into public.lab_actividad as a (account_id, company_id, cuenta_cotizacion, version, codigo, desde, guardado_por)
    values (v_acc, p_company, v_cuenta, p_version, v_codigo, v_desde, auth.uid())
    on conflict (company_id, cuenta_cotizacion, version, desde) do update set codigo = excluded.codigo, guardado_por = excluded.guardado_por, guardado_at = now()
    returning to_jsonb(a) into v_despues;
  end if;
  if v_antes ->> 'codigo' is distinct from v_codigo then
    insert into public.lab_cambio (account_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
    values (v_acc, 'lab_actividad', (coalesce(v_despues, v_antes) ->> 'id')::uuid, 'codigo', v_antes, v_despues, v_desde, 'Actividad de la cuenta de cotización', auth.uid());
  end if;
  return jsonb_build_object('ok', true);
end $$;
comment on function public.lab_actividad_guardar(uuid, text, text, text, date) is 'NOM2c (27/12/2026). Con qué actividad (CNAE de cuatro cifras) cotiza una cuenta de cotización desde una fecha. Pide Laboral, modificar, en esa empresa.';

-- ═════════════════════════ 5 · Lo que entra en el cálculo ═════════════════════════
-- Los festivos de un centro en un mes. Nulo si de ese año no hay ninguno. «faltan»: lo que no se sabe.
--   · Municipio: el del centro o, si no lo dice, el de la empresa. Comunidad: solo se sabe la de Madrid, por la ciudad o por el código postal de la empresa.
--   · En tax_holiday la lista de Madrid está entera (ES-MD) y la nacional (ES) lleva días que son de unas comunidades y no de otras: fuera de Madrid valen los que están en las dos.
create or replace function public._nom_festivos(p_company uuid, p_location uuid, p_anio int, p_mes int) returns jsonb
language sql stable set search_path = public as $$
  with sitio as (
    select c.account_id, public._lab_norm(nullif(btrim(coalesce(l.city, c.fiscal_city)), '')) as ciudad,
           coalesce(public._lab_norm(coalesce(l.city, c.fiscal_city)) = 'madrid', false)
             or (c.fiscal_postal_code like '28%' and (l.city is null or public._lab_norm(l.city) = public._lab_norm(c.fiscal_city))) as madrid
      from public.company c left join public.locations l on l.id = p_location where c.id = p_company
  ), t as (
    select h.day, h.scope from public.tax_holiday h where h.day >= make_date(p_anio, 1, 1) and h.day <= make_date(p_anio, 12, 31)
  ), dias as (
    select t.day from t, sitio s where t.scope = 'ES-MD' and (s.madrid or (exists (select 1 from t e where e.day = t.day and e.scope = 'ES')))
    union
    select h.holiday_date from public.holiday_calendar h, sitio s
     where h.holiday_date >= make_date(p_anio, 1, 1) and h.holiday_date <= make_date(p_anio, 12, 31)
       and case when h.account_id is null and h.location_id is null then h.scope = 'local' and public._lab_norm(h.region_code) = s.ciudad
                else h.account_id = s.account_id and (h.location_id is null or h.location_id = p_location) end
  )
  select case when exists (select 1 from t) then jsonb_build_object(
    'dias', (select coalesce(jsonb_agg(d.day order by d.day), '[]') from dias d where d.day >= make_date(p_anio, p_mes, 1) and d.day < make_date(p_anio, p_mes, 1) + interval '1 month'),
    'faltan', (select to_jsonb(array_remove(array[case when not s.madrid then 'los de su comunidad' end,
       case when not exists (select 1 from public.holiday_calendar h where h.scope = 'local' and h.holiday_date >= make_date(p_anio, 1, 1) and h.holiday_date <= make_date(p_anio, 12, 31)
                              and ((h.account_id is null and h.location_id is null and public._lab_norm(h.region_code) = s.ciudad) or (h.account_id = s.account_id and (h.location_id is null or h.location_id = p_location))))
            then 'los de su municipio' end], null)) from sitio s)) end
$$;

-- Una fila por contrato que está de alta algún día del mes, y otra por quien estaba de alta según su ficha y no tiene contrato, aunque ya se haya ido. «entrada», por partes; «huellas», una por parte.
-- Las filas del contrato van con todas sus claves, también las nulas: el motor distingue «nulo» de «no viene». Lo que añade la ALT1c se lee si está.
create or replace function public._nom_personas(p_account uuid, p_company uuid, p_anio int, p_mes int, p_personas uuid[] default null)
returns table (employee_id uuid, contrato_id uuid, fecha_conceptos date, entrada jsonb, huellas jsonb)
language sql stable set search_path = public as $$
  with fechas as (select make_date(p_anio, p_mes, 1) as pri, (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date as ult),
  gente as (
    select e.* from public.employees e where e.account_id = p_account and e.company_id = p_company and (p_personas is null or e.id = any (p_personas))
  ), suyos as (
    select g.id as persona, k.id as contrato, case when k.fecha_baja < f.ult then k.fecha_baja else f.ult end as hasta, to_jsonb(k) as k, to_jsonb(g) as g, g.location_id as centro
      from gente g cross join fechas f join public.lab_contrato k on k.account_id = p_account and k.employee_id = g.id
     where (k.fecha_alta is null or k.fecha_alta <= f.ult) and (k.fecha_baja is null or k.fecha_baja >= f.pri)
    union all
    select g.id, null, f.ult, null, to_jsonb(g), g.location_id from gente g cross join fechas f
      left join lateral (select min(k.fecha_alta) as primera, bool_or((k.fecha_alta is null or k.fecha_alta <= f.ult) and (k.fecha_baja is null or k.fecha_baja >= f.pri)) as en_el_mes,
                                bool_or(k.fecha_baja < f.pri) as antes, bool_or(k.fecha_alta > f.ult) as despues
                           from public.lab_contrato k where k.account_id = p_account and k.employee_id = g.id) k on true
     where (g.active or g.end_date is not null) and (g.end_date is null or g.end_date >= f.pri) and coalesce(g.start_date, k.primera, f.pri) <= f.ult
       and not coalesce(k.en_el_mes, false) and not coalesce(k.antes and k.despues, false)   -- entre un contrato y otro no falta nada
  ), en_otras as (
    -- El mismo documento, de alta este mes en otra empresa de la cuenta: puede ser pluriempleo.
    select distinct upper(regexp_replace(e.dni, '[^0-9A-Za-z]', '', 'g')) as doc
      from public.employees e cross join fechas f where e.account_id = p_account and e.company_id <> p_company and btrim(e.dni) <> ''
       and (exists (select 1 from public.lab_contrato k where k.employee_id = e.id and (k.fecha_alta is null or k.fecha_alta <= f.ult) and (k.fecha_baja is null or k.fecha_baja >= f.pri))
            or (e.active and (e.start_date is null or e.start_date <= f.ult) and (e.end_date is null or e.end_date >= f.pri)))
  ), ultima as (
    -- La condición que rige al final: de ella salen la cuenta, el convenio y el centro.
    select s.*, public._nom_cuenta(c.cuenta_cotizacion) as cuenta, c.convenio_codigo, coalesce(c.location_id, s.centro) as su_centro, to_jsonb(c) ->> 'irpf_min_pct' as irpf_min, to_jsonb(c) ->> 'irpf_max_pct' as irpf_max
      from suyos s left join lateral (select x.* from public.lab_contrato_condicion x where x.contrato_id = s.contrato and x.vigente_desde <= s.hasta order by x.vigente_desde desc limit 1) c on true
  ), centros as (
    select x.centro, public._nom_festivos(p_company, x.centro, p_anio, p_mes) as festivos
      from (select distinct u.su_centro as centro from ultima u) x
  ), partes as (
    select s.persona, s.contrato, s.hasta, jsonb_build_object(
      'ficha', (select jsonb_build_object('nombre', s.g -> 'name', 'nif', s.g -> 'dni', 'nacimiento', s.g -> 'birth_date', 'naf', p.naf, 'codigo', p.codigo_cegid, 'discapacidad', p.discapacidad, 'autonomo', to_jsonb(p) -> 'autonomo', 'no_residente', to_jsonb(p) -> 'no_residente',
                         -- Solo lo de este mes o antes: irse en julio no cambia mayo.
                         'baja', case when (s.g ->> 'end_date')::date <= f.ult then s.g -> 'end_date' end, 'baja_sin_fecha', not (s.g ->> 'active')::boolean and s.g ->> 'end_date' is null,
                         'en_otra_empresa', exists (select 1 from en_otras o where o.doc = upper(regexp_replace(s.g ->> 'dni', '[^0-9A-Za-z]', '', 'g'))))
                  from fechas f left join public.lab_persona p on p.employee_id = s.persona),
      'contrato', case when s.contrato is not null then jsonb_build_object('numero', s.k -> 'numero', 'clave', s.k -> 'clave', 'fecha_alta', s.k -> 'fecha_alta', 'fecha_fin_prevista', s.k -> 'fecha_fin_prevista',
                    'fecha_baja', s.k -> 'fecha_baja', 'antiguedad_reconocida', s.k -> 'antiguedad_reconocida', 'antiguedad_solo_trabajado', s.k -> 'antiguedad_solo_trabajado') end,
      'condiciones', (select coalesce(jsonb_agg(jsonb_build_object('vigente_desde', c.vigente_desde, 'vigente_hasta', c.vigente_hasta, 'grupo_cotizacion', c.grupo_cotizacion, 'jornada', c.jornada,
                        'coef_parcial', c.coef_parcial::text, 'horas_semana', c.horas_semana::text, 'pagas_anuales', c.pagas_anuales, 'pagas_prorrateadas', c.pagas_prorrateadas,
                        'cuenta_cotizacion', public._nom_cuenta(c.cuenta_cotizacion), 'convenio_codigo', c.convenio_codigo, 'categoria', c.categoria, 'puesto', c.puesto, 'bonificaciones', c.bonificaciones,
                        'ocupacion_at', to_jsonb(c) -> 'ocupacion_at', 'tipo_contratacion', to_jsonb(c) -> 'tipo_contratacion', 'colectivo', to_jsonb(c) -> 'colectivo', 'pluriempleo', to_jsonb(c) -> 'pluriempleo',
                        'cotizacion_especial', to_jsonb(c) -> 'cotizacion_especial', 'hijo_autonomo', to_jsonb(c) -> 'hijo_autonomo', 'guarda_legal', to_jsonb(c) -> 'guarda_legal') order by c.vigente_desde), '[]')
                      from public.lab_contrato_condicion c, fechas f where c.contrato_id = s.contrato and c.vigente_desde <= f.ult),
      'salario', jsonb_build_object(
        'filas', (select coalesce(jsonb_agg(jsonb_build_object('concepto_codigo', x.concepto_codigo, 'importe', x.importe::text, 'periodicidad', x.periodicidad, 'origen', x.origen,
                    'vigente_desde', x.vigente_desde, 'vigente_hasta', x.vigente_hasta, 'lote_id', x.lote_id) order by x.vigente_desde, x.concepto_codigo, x.id), '[]')
                    from public.lab_persona_concepto x, fechas f where x.employee_id = s.persona and x.contrato_id = s.contrato and x.vigente_desde <= f.ult),
        'sueltas', (select count(*) from public.lab_persona_concepto x, fechas f where x.employee_id = s.persona and x.contrato_id is null and x.vigente_desde <= f.ult and (x.vigente_hasta is null or x.vigente_hasta >= f.pri))),
      'ausencias', (select coalesce(jsonb_agg(jsonb_build_object('tipo', v.type, 'desde', v.start_date, 'hasta', v.end_date, 'estado', v.status, 'pagada', v.paid) order by v.start_date, v.id), '[]')
                      from public.vacations v, fechas f where v.employee_id = s.persona and v.type <> 'vacaciones' and v.status in ('solicitada', 'aprobada') and v.start_date <= f.ult and v.end_date >= f.pri),
      'actividad', (select coalesce(jsonb_agg(jsonb_build_object('version', a.version, 'codigo', a.codigo) order by a.version), '[]')
                      from (select distinct on (x.version) x.version, x.codigo from public.lab_actividad x, fechas f
                             where x.company_id = p_company and x.cuenta_cotizacion = s.cuenta and x.desde <= f.ult order by x.version, x.desde desc) a),
      -- Hasta que se calcule la retención (NOM3): la última de Cegid o la que ha pedido la persona, la mayor. El mínimo y el máximo son los que pone su contrato.
      'retencion', (select jsonb_build_object('cegid', p.irpf_cegid_pct::text, 'pedida', m.tipo_voluntario_pct::text, 'minimo', s.irpf_min, 'maximo', s.irpf_max)
                      from (select 1) uno left join public.lab_persona p on p.employee_id = s.persona
                      left join lateral (select x.tipo_voluntario_pct from public.lab_modelo_145 x, fechas f where x.employee_id = s.persona and x.efecto_desde <= f.ult order by x.efecto_desde desc, x.created_at desc limit 1) m on true),
      'convenio', (select jsonb_build_object('horas_dia', max(v.horas_dia)::text) from public.lab_convenio v where v.account_id = p_account and v.codigo = s.convenio_codigo),
      'festivos', (select z.festivos from centros z where z.centro is not distinct from s.su_centro)
    ) as entrada
      from ultima s
  )
  select p.persona, p.contrato, p.hasta, p.entrada, (select jsonb_object_agg(e.key, md5(e.value::text)) from jsonb_each(p.entrada) e)
    from partes p order by p.entrada -> 'ficha' ->> 'nombre', p.persona, p.entrada -> 'contrato' ->> 'fecha_alta', p.contrato
$$;

-- Los conceptos de un día, con la huella de cada uno.
create or replace function public._nom_conceptos(p_account uuid, p_fecha date) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg((to_jsonb(k) - 'cambios' - 'nota') || jsonb_build_object('nota', null, 'huella', md5((to_jsonb(k) - 'cambios' - 'nota')::text)) order by k.orden, k.codigo), '[]')
    from public._lab_concepto_resolver(p_account, p_fecha) k
$$;
create or replace function public._nom_huella_reglas(p_fecha date) returns text
language sql stable set search_path = public as $$
  select md5(coalesce(string_agg(concat_ws('|', r.clave, r.ambito::text, trim_scale(r.valor)::text, r.estado), E'\n' order by r.clave, r.ambito::text), '')) from public.lab_regla_en(p_fecha) r
$$;

-- La versión del cálculo que vale: la misma que VERSION_MOTOR (_shared/nomina/mes.ts), y lo comprueba una prueba. Un recibo de otra hay que recalcularlo.
create or replace function public._nom_motor() returns text language sql immutable set search_path = public as $$ select 'nom2c-1'::text $$;

-- Todo lo que necesita el cálculo, de una vez. Solo para el servidor: quien llama ya ha pasado por nom_puedo_calcular.
-- cubre: las personas de las que se guarda o se quita recibo, también las que tenían uno y ya no tienen contrato en el mes.
create or replace function public._nom_entrada(p_account uuid, p_company uuid, p_anio int, p_mes int, p_personas uuid[] default null) returns jsonb
language plpgsql stable set search_path = public set jit = off as $$
declare v_ult date := (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date; v_conceptos jsonb; v_todos text; v_personas jsonb; v_fechas date[]; v_otros jsonb := '{}'; v_f date; c jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(p)), '[]'), array_agg(distinct p.fecha_conceptos) into v_personas, v_fechas from public._nom_personas(p_account, p_company, p_anio, p_mes, p_personas) p;
  v_conceptos := public._nom_conceptos(p_account, v_ult);
  v_todos := md5(v_conceptos::text);
  -- Quien acaba antes, con los de su último día, si son otros.
  foreach v_f in array coalesce(v_fechas, '{}') loop
    if v_f <> v_ult then
      c := public._nom_conceptos(p_account, v_f);
      if md5(c::text) <> v_todos then v_otros := v_otros || jsonb_build_object(v_f::text, c); end if;
    end if;
  end loop;
  return jsonb_build_object(
    'estado', (select m.estado from public.nom_mes m where m.company_id = p_company and m.anio = p_anio and m.mes = p_mes),
    'personas', v_personas,
    'cubre', (select coalesce(jsonb_agg(distinct x.id), '[]') from (
        select (p.value ->> 'employee_id')::uuid as id from jsonb_array_elements(v_personas) p
        union select r.employee_id from public.nom_recibo r join public.nom_mes m on m.id = r.mes_id
               where m.company_id = p_company and m.anio = p_anio and m.mes = p_mes and (p_personas is null or r.employee_id = any (p_personas))) x),
    'conceptos', v_conceptos, 'otros_conceptos', v_otros,
    'reglas', (select coalesce(jsonb_agg(to_jsonb(r) - 'id' - 'consultado'), '[]') from public.lab_regla_en(v_ult) r),
    'huellas', jsonb_build_object('reglas', public._nom_huella_reglas(v_ult), 'conceptos', v_todos));
end $$;

-- ═════════════════════════ 6 · Guardar ═════════════════════════
-- p_personas: de quién se guarda (lo que tuvieran y no venga, se quita). p_recibos: lo que devuelve calcularMes (_shared/nomina/mes.ts), en céntimos.
create or replace function public._nom_guardar(p_account uuid, p_company uuid, p_anio int, p_mes int, p_quien uuid, p_motor text, p_personas uuid[], p_recibos jsonb) returns uuid
language plpgsql set search_path = public as $$
declare v_mes public.nom_mes; v_mal text; v_ahora timestamptz := clock_timestamp();
begin
  if not exists (select 1 from public.company c join public.accounts a on a.id = c.account_id where c.id = p_company and c.account_id = p_account and a.product_brand is not null) then
    raise exception 'EMPRESA_AJENA' using errcode = '42501';
  end if;
  insert into public.nom_mes (account_id, company_id, anio, mes) values (p_account, p_company, p_anio, p_mes) on conflict (company_id, anio, mes) do nothing;
  select * into v_mes from public.nom_mes m where m.company_id = p_company and m.anio = p_anio and m.mes = p_mes for update;
  if v_mes.estado <> 'borrador' then raise exception 'NOMINA_NO_BORRADOR' using errcode = '55000', hint = 'Las nóminas de ese mes ya están revisadas o aprobadas.'; end if;

  create temp table if not exists _nom_r (id uuid, r jsonb) on commit drop;
  truncate _nom_r;
  insert into _nom_r select gen_random_uuid(), x.value from jsonb_array_elements(p_recibos) x;
  if exists (select 1 from _nom_r x left join public.employees e on e.id = (x.r ->> 'employee_id')::uuid
             left join public.lab_contrato k on k.id = (x.r ->> 'contrato_id')::uuid
              where e.company_id is distinct from p_company or e.account_id <> p_account or not e.id = any (p_personas)
                 or (x.r ->> 'contrato_id' is not null and k.employee_id is distinct from e.id)) then
    raise exception 'PERSONA_AJENA' using errcode = '42501';
  end if;

  -- Nadie se queda con un recibo de un contrato que ya no está en el mes.
  delete from public.nom_recibo o where o.mes_id = v_mes.id and o.employee_id = any (p_personas)
     and not exists (select 1 from _nom_r x where (x.r ->> 'employee_id')::uuid = o.employee_id and (x.r ->> 'contrato_id')::uuid is not distinct from o.contrato_id and o.numero = 1);
  -- El recibo conserva su identificador al recalcular.
  update _nom_r x set id = o.id from public.nom_recibo o
   where o.mes_id = v_mes.id and o.numero = 1 and o.employee_id = (x.r ->> 'employee_id')::uuid and o.contrato_id is not distinct from (x.r ->> 'contrato_id')::uuid;
  delete from public.nom_linea l using _nom_r x where l.recibo_id = x.id;
  delete from public.nom_cuota q using _nom_r x where q.recibo_id = x.id;
  insert into public.nom_recibo as o (id, mes_id, account_id, company_id, employee_id, contrato_id, calculado, motivos, avisos, provisional, dias, devengado, base_comunes, base_accidentes, base_irpf,
      ss_trabajador, irpf, especie, descuentos, liquido, ss_empresa, pago_delegado, coste, detalle, motor, entrada, huellas, reglas, conceptos, calculado_por, calculado_at)
  select x.id, v_mes.id, p_account, p_company, (x.r ->> 'employee_id')::uuid, (x.r ->> 'contrato_id')::uuid, (x.r ->> 'calculado')::boolean,
         array(select jsonb_array_elements_text(x.r -> 'motivos')), array(select jsonb_array_elements_text(x.r -> 'avisos')), (x.r ->> 'calculado')::boolean and x.r -> 'avisos' <> '[]',
         (t ->> 'dias')::smallint, (t ->> 'devengado')::numeric / 100, (t ->> 'base_comunes')::numeric / 100, (t ->> 'base_accidentes')::numeric / 100, (t ->> 'base_irpf')::numeric / 100,
         (t ->> 'ss_trabajador')::numeric / 100, (t ->> 'irpf')::numeric / 100, (t ->> 'especie')::numeric / 100, (t ->> 'descuentos')::numeric / 100, (t ->> 'liquido')::numeric / 100,
         (t ->> 'ss_empresa')::numeric / 100, (t ->> 'pago_delegado')::numeric / 100, (t ->> 'coste')::numeric / 100,
         coalesce(nullif(x.r -> 'detalle', 'null'), '{}'), p_motor, x.r -> 'entrada', x.r -> 'huellas', x.r -> 'reglas', x.r -> 'conceptos', p_quien, v_ahora
    from _nom_r x cross join lateral (select nullif(x.r -> 'totales', 'null') as t) y
  on conflict (id) do update set calculado = excluded.calculado, motivos = excluded.motivos, avisos = excluded.avisos, provisional = excluded.provisional, dias = excluded.dias, devengado = excluded.devengado,
      base_comunes = excluded.base_comunes, base_accidentes = excluded.base_accidentes, base_irpf = excluded.base_irpf, ss_trabajador = excluded.ss_trabajador, irpf = excluded.irpf, especie = excluded.especie,
      descuentos = excluded.descuentos, liquido = excluded.liquido, ss_empresa = excluded.ss_empresa, pago_delegado = excluded.pago_delegado, coste = excluded.coste, detalle = excluded.detalle, motor = excluded.motor,
      entrada = excluded.entrada, huellas = excluded.huellas, reglas = excluded.reglas, conceptos = excluded.conceptos, calculado_por = excluded.calculado_por, calculado_at = excluded.calculado_at;
  insert into public.nom_linea (recibo_id, orden, account_id, company_id, codigo, nombre, clase, importe, explicacion, cra, cuenta_contable)
  select x.id, l.ordinality, p_account, p_company, l.value ->> 'codigo', l.value ->> 'nombre', l.value ->> 'clase', (l.value ->> 'centimos')::numeric / 100, l.value ->> 'cuenta', l.value ->> 'cra', l.value ->> 'cuenta_contable'
    from _nom_r x cross join lateral jsonb_array_elements(x.r -> 'lineas') with ordinality l;
  insert into public.nom_cuota (recibo_id, orden, account_id, company_id, contingencia, paga, base, tipo_pct, importe, explicacion)
  select x.id, q.ordinality, p_account, p_company, q.value ->> 'contingencia', q.value ->> 'paga', (q.value ->> 'base')::numeric / 100, (q.value ->> 'tipo')::numeric / 100, (q.value ->> 'centimos')::numeric / 100, q.value ->> 'cuenta'
    from _nom_r x cross join lateral jsonb_array_elements(x.r -> 'cuotas') with ordinality q;

  -- El detalle suma los totales, o no se guarda nada.
  select string_agg(distinct w.que, ', ') into v_mal
    from _nom_r x join public.nom_recibo o on o.id = x.id
    cross join lateral (select coalesce(sum(l.importe) filter (where l.clase <> 'deduccion'), 0) as cobra, coalesce(sum(l.importe) filter (where l.clase = 'deduccion'), 0) as descuenta,
                               coalesce(sum(l.importe) filter (where l.clase = 'especie'), 0) as especie from public.nom_linea l where l.recibo_id = o.id) l
    cross join lateral (select coalesce(sum(q.importe) filter (where q.paga = 'trabajador'), 0) as t, coalesce(sum(q.importe) filter (where q.paga = 'empresa'), 0) as e from public.nom_cuota q where q.recibo_id = o.id) q
    cross join lateral (select coalesce(sum((z.value ->> 'centimos')::numeric), 0) / 100 as r from jsonb_array_elements(case when o.calculado then o.detalle -> 'retencion' else '[]' end) z) z
    cross join lateral (values ('devengado', l.cobra, o.devengado), ('descuentos', l.descuenta, o.descuentos), ('especie', l.especie, o.especie), ('ss_trabajador', q.t, o.ss_trabajador), ('ss_empresa', q.e, o.ss_empresa), ('irpf', z.r, o.irpf)) w(que, suma, total)
   where w.suma <> coalesce(w.total, 0);
  if v_mal is not null then raise exception 'NOMINA_NO_CUADRA: %', v_mal using errcode = '23514'; end if;

  update public.nom_mes set calculado_por = p_quien, calculado_at = v_ahora where id = v_mes.id;
  return v_mes.id;
end $$;

-- ═════════════════════════ 7 · Ver el mes ═════════════════════════
-- Por recibo, qué ha cambiado desde que se calculó. Y las personas a las que les falta el recibo o les sobra.
create or replace function public._nom_mes_filas(p_account uuid, p_company uuid, p_anio int, p_mes int)
returns table (recibo_id uuid, employee_id uuid, contrato_id uuid, nombre text, contrato text, cambios text[])
language sql stable set search_path = public as $$
  with f as (select (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date as ult),
  ahora as (select * from public._nom_personas(p_account, p_company, p_anio, p_mes)),
  hechos as (select r.* from public.nom_recibo r join public.nom_mes m on m.id = r.mes_id where m.company_id = p_company and m.anio = p_anio and m.mes = p_mes),
  todas as (select public._nom_huella_reglas(f.ult) as reglas, md5(public._nom_conceptos(p_account, f.ult)::text) as conceptos from f),
  -- De los calculados, solo los valores y los conceptos que usó cada uno. De los que no, cualquiera: puede haber llegado el que faltaba.
  -- Cada valor se mira una vez con cada actividad, no una vez por recibo.
  usos as (select h.id, u.value as uso, h.entrada -> 'actividad' as actividad from hechos h cross join lateral jsonb_array_elements(h.reglas) u where h.calculado),
  pasados as (
    select d.uso, d.actividad from (select distinct u.uso, u.actividad from usos u) d cross join f
      left join public.lab_regla g on g.clave = d.uso ->> 'clave' and g.ambito = d.uso -> 'ambito' and g.desde <= f.ult and (g.hasta is null or g.hasta >= f.ult)
     where g.id is null or g.valor <> (d.uso ->> 'valor')::numeric or g.estado <> d.uso ->> 'estado'
            -- Los accidentes van por el código de actividad más largo que haya: puede haber llegado uno que se ajuste más.
            or (g.ambito ? 'cnae' and exists (
                  select 1 from public.lab_regla z join jsonb_array_elements(d.actividad) a on a.value ->> 'version' = z.ambito ->> 'cnae_version'
                   where z.clave = g.clave and z.ambito - 'cnae' = g.ambito - 'cnae' and length(z.ambito ->> 'cnae') > length(g.ambito ->> 'cnae') and a.value ->> 'codigo' like (z.ambito ->> 'cnae') || '%'
                     and z.desde <= f.ult and (z.hasta is null or z.hasta >= f.ult)))
  ), ley as (
    select distinct u.id from usos u join pasados p on p.uso = u.uso and p.actividad = u.actividad
  ), dias as (
    select a.fecha_conceptos as dia, public._nom_conceptos(p_account, a.fecha_conceptos) as lista from (select distinct x.fecha_conceptos from ahora x) a
  ), delDia as (
    select d.dia, k.value ->> 'codigo' as codigo, k.value ->> 'huella' as huella from dias d cross join lateral jsonb_array_elements(d.lista) k
  ), conceptos as (
    select distinct h.id from hechos h join ahora a on a.employee_id = h.employee_id and a.contrato_id is not distinct from h.contrato_id
      cross join lateral jsonb_each_text(h.conceptos) u left join delDia k on k.dia = a.fecha_conceptos and k.codigo = u.key
     where h.calculado and k.huella is distinct from u.value
  )
  select h.id, coalesce(h.employee_id, a.employee_id), coalesce(h.contrato_id, a.contrato_id), coalesce(a.entrada, h.entrada) -> 'ficha' ->> 'nombre', coalesce(a.entrada, h.entrada) -> 'contrato' ->> 'numero',
         case when h.id is null then '{}'::text[]
              when a.employee_id is null then array['Ya no tiene contrato en este mes.']
              else array(select 'Ha cambiado ' || n.texto || '.' from (values (1, 'ficha', 'su ficha'), (2, 'contrato', 'su contrato'), (3, 'condiciones', 'su jornada, su grupo u otra condición del contrato'), (4, 'salario', 'su salario'),
                           (5, 'ausencias', 'alguna ausencia'), (6, 'actividad', 'la actividad de su cuenta de cotización'), (7, 'retencion', 'su retención'), (8, 'convenio', 'la jornada de su convenio'), (9, 'festivos', 'el calendario de festivos')) n(o, clave, texto)
                          where h.huellas ->> n.clave is distinct from a.huellas ->> n.clave order by n.o)
                   || case when h.motor <> public._nom_motor() then array['Ha cambiado la forma de calcular de Sumied.'] else '{}' end
                   || case when exists (select 1 from ley where ley.id = h.id) or (not h.calculado and h.huellas ->> 'reglas' is distinct from t.reglas) then array['Ha cambiado un valor de la ley.'] else '{}' end
                   || case when exists (select 1 from conceptos c where c.id = h.id) or (not h.calculado and h.huellas ->> 'conceptos' is distinct from t.conceptos) then array['Ha cambiado cómo se calcula un concepto.'] else '{}' end end
    from hechos h full join ahora a on a.employee_id = h.employee_id and a.contrato_id is not distinct from h.contrato_id cross join todas t
$$;

-- El mes de una empresa: la cifra (líquido), la cuenta que la suma y cada recibo. Pide Laboral, ver, en esa empresa.
--   liquido = devengado - ss_trabajador - irpf - otros · coste = devengado + ss_empresa - pago_delegado, sumando solo los calculados.
--   recibos = calculados + sin_calcular + por_calcular. Una persona con dos contratos en el mes tiene dos recibos.
--   sin_empresa: gente de alta ese mes en la cuenta sin decir en qué empresa. No está en ninguna: podría ser de esta.
create or replace function public.nom_mes_ver(p_company uuid, p_anio int, p_mes int) returns jsonb
language plpgsql stable security definer set search_path = public set jit = off as $$
declare v_acc uuid := (select c.account_id from public.company c where c.id = p_company); m public.nom_mes; r jsonb;
begin
  if v_acc is null or not public._nom_puede(v_acc, p_company, 1) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if p_anio is null or p_anio not between 2023 and 2100 or p_mes is null or p_mes not between 1 and 12 then raise exception 'MES_NO_VALIDO' using errcode = '22023'; end if;
  select * into m from public.nom_mes x where x.company_id = p_company and x.anio = p_anio and x.mes = p_mes;
  with f as (
    select x.*, o.calculado, o.provisional, o.motivos, o.avisos, o.dias, o.devengado, o.ss_trabajador, o.irpf, o.especie + o.descuentos as otros, o.liquido, o.ss_empresa, o.pago_delegado, o.coste, o.calculado_at
      from public._nom_mes_filas(v_acc, p_company, p_anio, p_mes) x left join public.nom_recibo o on o.id = x.recibo_id
  )
  select jsonb_build_object(
    'recibos', count(*), 'personas', count(distinct f.employee_id), 'calculados', count(*) filter (where f.calculado), 'sin_calcular', count(*) filter (where not f.calculado),
    'por_calcular', count(*) filter (where f.recibo_id is null), 'cambiados', count(*) filter (where f.cambios <> '{}'), 'provisionales', count(*) filter (where f.provisional),
    'totales', jsonb_build_object('devengado', coalesce(sum(f.devengado), 0), 'ss_trabajador', coalesce(sum(f.ss_trabajador), 0), 'irpf', coalesce(sum(f.irpf), 0), 'otros', coalesce(sum(f.otros), 0),
      'liquido', coalesce(sum(f.liquido), 0), 'ss_empresa', coalesce(sum(f.ss_empresa), 0), 'pago_delegado', coalesce(sum(f.pago_delegado), 0), 'coste', coalesce(sum(f.coste), 0)),
    'filas', coalesce(jsonb_agg(to_jsonb(f) order by f.calculado nulls first, f.nombre, f.contrato), '[]')) into r from f;
  return jsonb_build_object('empresa', p_company, 'anio', p_anio, 'mes', p_mes, 'estado', m.estado, 'calculado_at', m.calculado_at, 'revisado_at', m.revisado_at, 'aprobado_at', m.aprobado_at, 'cerrado_at', m.cerrado_at,
    'oficial', exists (select 1 from public.nom_empresa e where e.company_id = p_company and e.oficial_desde <= make_date(p_anio, p_mes, 1)),
    'sin_empresa', (select count(*) from public.employees e where e.account_id = v_acc and e.company_id is null and (e.active or e.end_date is not null)
                       and (e.start_date is null or e.start_date < make_date(p_anio, p_mes, 1) + interval '1 month') and (e.end_date is null or e.end_date >= make_date(p_anio, p_mes, 1))),
    'puede_modificar', public._nom_puede(v_acc, p_company, 2)) || r;
end $$;
comment on function public.nom_mes_ver(uuid, int, int) is 'NOM2c (27/12/2026). Las nóminas de una empresa en un mes: líquido y la cuenta que lo suma, cada recibo, qué falta y qué ha cambiado desde que se calculó.';

-- ═════════════════════════ 8 · Pasar el mes de estado ═════════════════════════
-- Devuelve {ok:true, estado} o {ok:false, impide:[…]}. Un mes no se da por revisado con gente fuera o con algo cambiado, ni se aprueba con algo provisional.
create or replace function public.nom_mes_estado(p_company uuid, p_anio int, p_mes int, p_a text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_acc uuid := public.nom_puedo_calcular(p_company); m public.nom_mes; v jsonb; v_impide text[]; n int;
begin
  if v_acc is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  select * into m from public.nom_mes x where x.company_id = p_company and x.anio = p_anio and x.mes = p_mes for update;
  if not found then return jsonb_build_object('ok', false, 'impide', jsonb_build_array('Las nóminas de ese mes no están calculadas.')); end if;
  if p_a is null or (m.estado, p_a) not in (('borrador', 'revisado'), ('revisado', 'borrador'), ('revisado', 'aprobado'), ('aprobado', 'cerrado')) then
    return jsonb_build_object('ok', false, 'impide', jsonb_build_array(case when m.estado = p_a then format('Ya está en «%s».', p_a) else format('De «%s» no se pasa a «%s».', m.estado, coalesce(p_a, '')) end));
  end if;
  if p_a in ('revisado', 'aprobado') then
    v := public.nom_mes_ver(p_company, p_anio, p_mes);
    n := (v ->> 'recibos')::int;                                                   if n = 0 then v_impide := v_impide || 'No hay ninguna nómina en ese mes.'::text; end if;
    n := (v ->> 'por_calcular')::int;                                              if n > 0 then v_impide := v_impide || case when n = 1 then 'Falta calcular una nómina.' else format('Faltan %s nóminas por calcular.', n) end; end if;
    n := (v ->> 'sin_calcular')::int;                                              if n > 0 then v_impide := v_impide || case when n = 1 then 'Una nómina no se ha podido calcular.' else format('%s nóminas no se han podido calcular.', n) end; end if;
    n := (v ->> 'cambiados')::int;                                                 if n > 0 then v_impide := v_impide || case when n = 1 then 'En una nómina ha cambiado algo: hay que recalcularla.' else format('En %s nóminas ha cambiado algo: hay que recalcularlas.', n) end; end if;
    n := (v ->> 'provisionales')::int; if p_a = 'aprobado' and n > 0 then v_impide := v_impide || case when n = 1 then 'Una nómina es provisional.' else format('%s nóminas son provisionales.', n) end; end if;
    if v_impide is not null then return jsonb_build_object('ok', false, 'impide', to_jsonb(v_impide)); end if;
  end if;
  update public.nom_mes set estado = p_a,
    revisado_por = case p_a when 'revisado' then auth.uid() when 'borrador' then null else revisado_por end, revisado_at = case p_a when 'revisado' then now() when 'borrador' then null else revisado_at end,
    aprobado_por = case p_a when 'aprobado' then auth.uid() else aprobado_por end, aprobado_at = case p_a when 'aprobado' then now() else aprobado_at end,
    cerrado_por = case p_a when 'cerrado' then auth.uid() else cerrado_por end, cerrado_at = case p_a when 'cerrado' then now() else cerrado_at end
   where id = m.id;
  insert into public.lab_cambio (account_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
  values (v_acc, 'nom_mes', m.id, 'estado', to_jsonb(m.estado), to_jsonb(p_a), make_date(p_anio, p_mes, 1), 'Nóminas del mes', auth.uid());
  return jsonb_build_object('ok', true, 'estado', p_a);
end $$;
comment on function public.nom_mes_estado(uuid, int, int, text) is 'NOM2c (27/12/2026). borrador → revisado → aprobado → cerrado; de revisado se vuelve a borrador, de aprobado no.';

-- ═════════════════════════ 9 · Permisos ═════════════════════════
revoke all on function public._nom_puede(uuid, uuid, int), public._nom_solo_borrador(), public._nom_mes_estado_ok(), public._nom_cuenta(text), public._nom_festivos(uuid, uuid, int, int),
  public._nom_personas(uuid, uuid, int, int, uuid[]), public._nom_conceptos(uuid, date), public._nom_huella_reglas(date), public._nom_motor(), public._nom_entrada(uuid, uuid, int, int, uuid[]),
  public._nom_guardar(uuid, uuid, int, int, uuid, text, uuid[], jsonb), public._nom_mes_filas(uuid, uuid, int, int) from public, anon, authenticated;
grant execute on function public._nom_puede(uuid, uuid, int) to authenticated, service_role;   -- la usan las políticas
grant execute on function public._nom_cuenta(text), public._nom_festivos(uuid, uuid, int, int), public._nom_personas(uuid, uuid, int, int, uuid[]), public._nom_conceptos(uuid, date), public._nom_huella_reglas(date), public._nom_motor(),
  public._nom_entrada(uuid, uuid, int, int, uuid[]), public._nom_guardar(uuid, uuid, int, int, uuid, text, uuid[], jsonb), public._nom_mes_filas(uuid, uuid, int, int) to service_role;
revoke all on function public.nom_puedo_calcular(uuid), public.lab_actividad_guardar(uuid, text, text, text, date), public.nom_mes_ver(uuid, int, int), public.nom_mes_estado(uuid, int, int, text) from public, anon;
grant execute on function public.nom_puedo_calcular(uuid), public.lab_actividad_guardar(uuid, text, text, text, date), public.nom_mes_ver(uuid, int, int), public.nom_mes_estado(uuid, int, int, text) to authenticated, service_role;

-- Para quien solo tiene permiso de una parte: lo que empieza por «nom_» es de Personal › Laboral, como lo que empieza por «lab_».
insert into public.conta_acceso_regla (orden, tipo, patron, modulo, apartado, escribe_en, propia, por_que)
values (31, 'ambos', '^nom_[a-z0-9_]+$', 'personal', 'laboral', null, true, 'las nóminas de Laboral')
on conflict (orden, tipo) do nothing;
do $$
declare t text;
begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    for t in select r.recurso from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso in ('lab_actividad', 'nom_empresa', 'nom_mes', 'nom_recibo', 'nom_linea', 'nom_cuota') loop
      perform public._acc_politica_poner(t);
    end loop;
  end if;
end $$;
