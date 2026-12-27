-- NOM2d (base) · LABORAL · lo que le faltaba a la pantalla de nóminas: que una persona confirme el sueldo y la retención, y leer el mes anterior.
-- cambia: _nom_personas, _nom_motor y nom_mes_ver · prueba: supabase/staging/sql/20261227_38ltz1_nom2d_prueba.sql
--
--   · Añade lab_retencion_confirmada y tres funciones (nom_confirmar_ver, nom_confirmar, _nom_mes_anterior).
--   · Reemplaza tres funciones de NOM2c, sin cambiar su firma. _nom_personas trae además la retención confirmada; nom_mes_ver, el mes anterior.
--   · Desde aquí, sin la retención confirmada por una persona la nómina no se calcula (_shared/nomina/mes.ts, versión nom2d-1).
--   · Confirmar el sueldo escribe en lab_persona_concepto como lo hace la ficha: lo de antes se cierra, no se pisa, y queda en lab_cambio.
--   · Sigue siendo de prueba: nada sale hacia la contabilidad, el portal, los modelos ni las cuotas. Folvy, igual: solo cuentas con marca.
-- Vuelta atrás: supabase/vuelta-atras/20261227T2100_38ltz1_nom2d_base.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.nom_mes') is null or to_regprocedure('public.nom_mes_ver(uuid,integer,integer)') is null then
    raise exception 'NOM2d necesita antes NOM2c.';
  end if;
end $$;

create table if not exists public.lab_retencion_confirmada (
  id             uuid primary key default gen_random_uuid(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  company_id     uuid not null references public.company(id) on delete cascade,
  employee_id    uuid not null references public.employees(id) on delete cascade,
  desde          date not null check (extract(day from desde) = 1),
  pct            numeric not null check (pct >= 0 and pct <= 100),
  cegid_visto    numeric,
  pedida_visto   numeric,
  confirmado_por uuid,
  confirmado_at  timestamptz not null default now(),
  unique (company_id, employee_id, desde)
);
create index if not exists lab_retencion_confirmada_persona on public.lab_retencion_confirmada (employee_id, desde);
comment on table public.lab_retencion_confirmada is 'NOM2d (27/12/2026). El porcentaje de retención que ha confirmado una persona del despacho, desde qué mes, y lo que tenía delante (última de Cegid y lo pedido). Se escribe con nom_confirmar y solo se lee desde el servidor y las funciones.';
alter table public.lab_retencion_confirmada enable row level security;
revoke all on public.lab_retencion_confirmada from anon, authenticated;
grant select, insert, update, delete on public.lab_retencion_confirmada to service_role;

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
      'retencion', (select jsonb_build_object('cegid', p.irpf_cegid_pct::text, 'pedida', m.tipo_voluntario_pct::text, 'minimo', s.irpf_min, 'maximo', s.irpf_max,
                      -- NOM2d: lo que ha confirmado una persona, si es de este año y lo que miró (Cegid y lo pedido) sigue igual. Si no, hay que confirmarlo otra vez.
                      'confirmada', (select r.pct::text from public.lab_retencion_confirmada r, fechas f
                                      where r.employee_id = s.persona and r.company_id = p_company and r.desde <= f.ult and r.desde >= make_date(p_anio, 1, 1)
                                        and r.cegid_visto is not distinct from p.irpf_cegid_pct and r.pedida_visto is not distinct from m.tipo_voluntario_pct
                                      order by r.desde desc limit 1))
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
create or replace function public._nom_motor() returns text language sql immutable set search_path = public as $$ select 'nom2d-1'::text $$;

-- El mes de antes, persona a persona (con dos contratos, sumados), para decir en palabras qué ha cambiado. Nulo si no se calculó.
create or replace function public._nom_mes_anterior(p_company uuid, p_anio int, p_mes int) returns jsonb
language sql stable set search_path = public as $$
  with m as (select * from public.nom_mes x where x.company_id = p_company and make_date(x.anio, x.mes, 1) = (make_date(p_anio, p_mes, 1) - interval '1 month')::date),
  r as (select o.* from public.nom_recibo o join m on m.id = o.mes_id where o.calculado),
  lineas as (
    select t.employee_id, jsonb_agg(jsonb_build_object('codigo', t.codigo, 'nombre', t.nombre, 'clase', t.clase, 'importe', t.importe) order by t.codigo) as lineas
      from (select r.employee_id, l.codigo, min(l.nombre) as nombre, l.clase, sum(l.importe) as importe from r join public.nom_linea l on l.recibo_id = r.id group by r.employee_id, l.codigo, l.clase) t
     group by t.employee_id
  )
  select case when exists (select 1 from r) then jsonb_build_object('anio', (select anio from m), 'mes', (select mes from m), 'personas', (
    select jsonb_agg(jsonb_build_object('employee_id', s.employee_id, 'devengado', s.devengado, 'ss_trabajador', s.ss_trabajador, 'irpf', s.irpf, 'otros', s.otros, 'liquido', s.liquido,
             'retencion', s.retencion, 'lineas', coalesce(l.lineas, '[]')))
      from (select r.employee_id, sum(r.devengado) as devengado, sum(r.ss_trabajador) as ss_trabajador, sum(r.irpf) as irpf, sum(r.especie + r.descuentos) as otros, sum(r.liquido) as liquido,
                   round(max((r.detalle -> 'retencion' -> 0 ->> 'tipo')::numeric) / 100, 2) as retencion
              from r group by r.employee_id) s
      left join lineas l on l.employee_id = s.employee_id)) end
$$;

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
    'puede_modificar', public._nom_puede(v_acc, p_company, 2),
    'anterior', public._nom_mes_anterior(p_company, p_anio, p_mes)) || r;
end $$;

-- ── Confirmar antes de calcular ──
-- Lo que hay que mirar de cada contrato del mes: sus conceptos de sueldo, su retención y la actividad de su cuenta. Pide Laboral, ver, en esa empresa.
create or replace function public.nom_confirmar_ver(p_company uuid, p_anio int, p_mes int) returns jsonb
language plpgsql stable security definer set search_path = public set jit = off as $$
declare v_acc uuid := (select c.account_id from public.company c where c.id = p_company); v_pri date; v_ult date; v jsonb;
begin
  if v_acc is null or not public._nom_puede(v_acc, p_company, 1) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if p_anio is null or p_anio not between 2023 and 2100 or p_mes is null or p_mes not between 1 and 12 then raise exception 'MES_NO_VALIDO' using errcode = '22023'; end if;
  v_pri := make_date(p_anio, p_mes, 1); v_ult := (v_pri + interval '1 month - 1 day')::date;
  with p as (select * from public._nom_personas(v_acc, p_company, p_anio, p_mes)),
  nombres as (select lower(k.codigo) as codigo, min(k.nombre) as nombre from public._lab_concepto_resolver(v_acc, v_ult) k group by 1)
  select coalesce(jsonb_agg(jsonb_build_object(
      'employee_id', p.employee_id, 'contrato_id', p.contrato_id, 'nombre', p.entrada -> 'ficha' ->> 'nombre', 'contrato', p.entrada -> 'contrato' ->> 'numero',
      'condicion', p.entrada -> 'condiciones' -> -1, 'retencion', p.entrada -> 'retencion',
      'conceptos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'codigo', x.concepto_codigo, 'nombre', coalesce(n.nombre, x.concepto_nombre, x.concepto_codigo), 'importe', x.importe,
                       'periodicidad', x.periodicidad, 'origen', x.origen, 'copiado', x.origen = 'pactado' and x.lote_id is not null, 'desde', x.vigente_desde) order by x.concepto_codigo, x.id), '[]')
                      from public.lab_persona_concepto x left join nombres n on n.codigo = lower(x.concepto_codigo)
                     where x.employee_id = p.employee_id and x.vigente_desde <= p.fecha_conceptos and (x.vigente_hasta is null or x.vigente_hasta >= p.fecha_conceptos)
                       and (x.contrato_id = p.contrato_id or (x.contrato_id is null and (select count(*) from p q where q.employee_id = p.employee_id) = 1)))
    ) order by p.entrada -> 'ficha' ->> 'nombre', p.entrada -> 'contrato' ->> 'fecha_alta'), '[]')
    into v from p where p.contrato_id is not null;
  return jsonb_build_object('puede_modificar', public._nom_puede(v_acc, p_company, 2), 'personas', v,
    'actividades', (select coalesce(jsonb_agg(jsonb_build_object('version', a.version, 'codigo', a.codigo, 'cuenta', a.cuenta_cotizacion, 'desde', a.desde) order by a.cuenta_cotizacion, a.version, a.desde desc), '[]')
                      from public.lab_actividad a where a.company_id = p_company and a.desde <= v_ult));
end $$;
comment on function public.nom_confirmar_ver(uuid, int, int) is 'NOM2d (27/12/2026). Lo que hay que confirmar antes de calcular un mes: sueldo y retención de cada contrato y la actividad de cada cuenta.';

-- p_personas: [{employee_id, contrato_id, sueldo?: [{id, importe}], retencion?: "14"}].
--   sueldo: TODAS las filas que enseña nom_confirmar_ver, con su importe (igual o cambiado; 0 la quita). Sin id, es el salario base de quien no tiene ninguno.
--   O entra todo o no entra nada. Devuelve {ok:true, confirmadas:n} o {ok:false, faltan:[{employee_id, mensaje}]}.
create or replace function public.nom_confirmar(p_company uuid, p_anio int, p_mes int, p_personas jsonb) returns jsonb
language plpgsql security definer set search_path = public set jit = off as $$
declare
  v_acc uuid := public.nom_puedo_calcular(p_company);
  v_pri date; v_ult date; v_desde date; v_hasta date; v_faltan jsonb := '[]'; q jsonb; s jsonb; p record; x public.lab_persona_concepto;
  v_emp uuid; v_con uuid; v_uno boolean; v_imp numeric; v_pct numeric; v_ids uuid[]; v_antes jsonb; v_despues jsonb; v_cegid numeric; v_pedida numeric; n int := 0;
begin
  if v_acc is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if p_anio is null or p_anio not between 2023 and 2100 or p_mes is null or p_mes not between 1 and 12 then raise exception 'MES_NO_VALIDO' using errcode = '22023'; end if;
  if jsonb_typeof(p_personas) is distinct from 'array' or jsonb_array_length(p_personas) = 0 then raise exception 'NADA_QUE_CONFIRMAR' using errcode = '22023'; end if;
  v_pri := make_date(p_anio, p_mes, 1); v_ult := (v_pri + interval '1 month - 1 day')::date;
  begin
    for q in select j.value from jsonb_array_elements(p_personas) j loop
      v_emp := (q ->> 'employee_id')::uuid; v_con := (q ->> 'contrato_id')::uuid;
      -- Dos confirmaciones a la vez de la misma persona van en fila.
      perform 1 from public.employees e where e.id = v_emp and e.company_id = p_company and e.account_id = v_acc for update;
      if not found then raise exception 'PERSONA_AJENA' using errcode = '42501'; end if;
      select z.contrato_id, z.fecha_conceptos, z.entrada into p from public._nom_personas(v_acc, p_company, p_anio, p_mes, array[v_emp]) z where z.contrato_id = v_con;
      if not found then
        v_faltan := v_faltan || jsonb_build_object('employee_id', v_emp, 'mensaje', 'Ese contrato ya no está en este mes. Vuelve a cargar la pantalla.'); continue;
      end if;
      v_uno := (select count(*) = 1 from public._nom_personas(v_acc, p_company, p_anio, p_mes, array[v_emp]));
      v_hasta := p.fecha_conceptos;
      v_desde := greatest(v_pri, (p.entrada -> 'contrato' ->> 'fecha_alta')::date);

      -- ── El sueldo ──
      if q ? 'sueldo' and jsonb_typeof(q -> 'sueldo') = 'array' then
        v_ids := array(select y.id from public.lab_persona_concepto y where y.employee_id = v_emp and y.vigente_desde <= v_hasta and (y.vigente_hasta is null or y.vigente_hasta >= v_hasta)
                          and (y.contrato_id = v_con or (y.contrato_id is null and v_uno)));
        if exists (select 1 from unnest(v_ids) i where not exists (select 1 from jsonb_array_elements(q -> 'sueldo') j where j.value ->> 'id' = i::text))
           or exists (select 1 from jsonb_array_elements(q -> 'sueldo') j where j.value ->> 'id' is not null and not (j.value ->> 'id')::uuid = any (v_ids))
           or (select count(*) from jsonb_array_elements(q -> 'sueldo') j where j.value ->> 'id' is null)
                > (case when exists (select 1 from public.lab_persona_concepto y where y.id = any (v_ids) and lower(y.concepto_codigo) = 'salario_base') then 0 else 1 end) then
          v_faltan := v_faltan || jsonb_build_object('employee_id', v_emp, 'mensaje', 'Su sueldo ha cambiado mientras lo mirabas. Vuelve a cargar la pantalla.'); continue;
        end if;
        select coalesce(jsonb_agg(jsonb_build_object('codigo', y.concepto_codigo, 'importe', y.importe, 'desde', y.vigente_desde, 'copiado', y.lote_id is not null) order by y.concepto_codigo, y.id), '[]')
          into v_antes from public.lab_persona_concepto y where y.id = any (v_ids);
        for s in select j.value from jsonb_array_elements(q -> 'sueldo') j loop
          v_imp := public._lab_num_finito(s ->> 'importe');
          if v_imp is null or v_imp < 0 or v_imp > 1000000 or v_imp <> round(v_imp, 2) then
            v_faltan := v_faltan || jsonb_build_object('employee_id', v_emp, 'mensaje', 'El sueldo es un importe en euros, sin negativos y con dos decimales como mucho.'); continue;
          end if;
          if s ->> 'id' is null then
            if v_imp = 0 then continue; end if;
            insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, concepto_nombre, importe, periodicidad, origen, vigente_desde)
            values (v_acc, v_emp, v_con, 'SALARIO_BASE', 'Salario base', v_imp, 'mes', 'pactado', v_desde);
            continue;
          end if;
          select * into x from public.lab_persona_concepto y where y.id = (s ->> 'id')::uuid;
          -- Lo que ya estaba pactado por alguien y no cambia, se queda como está, con su fecha.
          if v_imp = x.importe and x.lote_id is null and x.contrato_id is not null then continue; end if;
          if x.vigente_desde < v_desde then
            update public.lab_persona_concepto set vigente_hasta = v_desde - 1 where id = x.id;
          else
            delete from public.lab_persona_concepto where id = x.id;
          end if;
          if v_imp > 0 then
            insert into public.lab_persona_concepto (account_id, employee_id, contrato_id, concepto_codigo, concepto_nombre, importe, periodicidad, origen, vigente_desde, vigente_hasta)
            values (v_acc, v_emp, v_con, x.concepto_codigo, x.concepto_nombre, v_imp, x.periodicidad, x.origen, greatest(x.vigente_desde, v_desde), x.vigente_hasta);
          end if;
        end loop;
        select coalesce(jsonb_agg(jsonb_build_object('codigo', y.concepto_codigo, 'importe', y.importe, 'desde', y.vigente_desde, 'copiado', y.lote_id is not null) order by y.concepto_codigo, y.id), '[]')
          into v_despues from public.lab_persona_concepto y where y.employee_id = v_emp and y.vigente_desde <= v_hasta and (y.vigente_hasta is null or y.vigente_hasta >= v_hasta) and y.contrato_id = v_con;
        if v_antes is distinct from v_despues then
          insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
          values (v_acc, v_emp, 'lab_persona_concepto', v_con, 'conceptos', v_antes, v_despues, v_desde, 'Confirmado antes de calcular la nómina', auth.uid());
        end if;
      end if;

      -- ── La retención ──
      if q ->> 'retencion' is not null then
        v_pct := public._lab_num_finito(q ->> 'retencion');
        if v_pct is null or v_pct < 0 or v_pct > 100 or v_pct <> round(v_pct, 2) then
          v_faltan := v_faltan || jsonb_build_object('employee_id', v_emp, 'mensaje', 'La retención es un porcentaje entre 0 y 100, con dos decimales como mucho.'); continue;
        end if;
        v_cegid := (p.entrada -> 'retencion' ->> 'cegid')::numeric; v_pedida := (p.entrada -> 'retencion' ->> 'pedida')::numeric;
        v_antes := to_jsonb(p.entrada -> 'retencion' ->> 'confirmada');
        -- Las confirmaciones de meses posteriores dejan de valer: manda la última que se ha mirado.
        delete from public.lab_retencion_confirmada r where r.company_id = p_company and r.employee_id = v_emp and r.desde > v_pri;
        insert into public.lab_retencion_confirmada as r (account_id, company_id, employee_id, desde, pct, cegid_visto, pedida_visto, confirmado_por)
        values (v_acc, p_company, v_emp, v_pri, v_pct, v_cegid, v_pedida, auth.uid())
        on conflict (company_id, employee_id, desde) do update set pct = excluded.pct, cegid_visto = excluded.cegid_visto, pedida_visto = excluded.pedida_visto,
          confirmado_por = excluded.confirmado_por, confirmado_at = now();
        insert into public.lab_cambio (account_id, employee_id, tabla, registro_id, campo, antes, despues, fecha_efecto, motivo, quien)
        values (v_acc, v_emp, 'lab_retencion_confirmada', v_emp, 'pct', v_antes, to_jsonb(v_pct::text), v_pri, 'Retención confirmada antes de calcular la nómina', auth.uid());
      end if;
      n := n + 1;
    end loop;
    if v_faltan <> '[]' then raise exception 'DESHACER' using errcode = 'P0001'; end if;
  exception when raise_exception then
    if sqlerrm <> 'DESHACER' then raise; end if;
    return jsonb_build_object('ok', false, 'faltan', v_faltan);
  end;
  return jsonb_build_object('ok', true, 'confirmadas', n);
end $$;
comment on function public.nom_confirmar(uuid, int, int, jsonb) is 'NOM2d (27/12/2026). Una persona confirma (o cambia) el sueldo y la retención antes de calcular. Pide Laboral, modificar, en esa empresa. No cambia nada en Cegid.';

revoke all on function public._nom_mes_anterior(uuid, int, int) from public, anon, authenticated;
grant execute on function public._nom_mes_anterior(uuid, int, int) to service_role;
revoke all on function public.nom_confirmar_ver(uuid, int, int), public.nom_confirmar(uuid, int, int, jsonb) from public, anon;
grant execute on function public.nom_confirmar_ver(uuid, int, int), public.nom_confirmar(uuid, int, int, jsonb) to authenticated, service_role;

do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null
     and exists (select 1 from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'lab_retencion_confirmada') then
    perform public._acc_politica_poner('lab_retencion_confirmada');
  end if;
end $$;
