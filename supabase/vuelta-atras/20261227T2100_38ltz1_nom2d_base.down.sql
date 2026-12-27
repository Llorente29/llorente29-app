-- Vuelta atrás de 20261227T2100 (NOM2d, base): quita lo nuevo y deja _nom_personas como la puso LAB9b, y _nom_motor y nom_mes_ver como las puso NOM2c.
-- Los sueldos ya confirmados se quedan, con su historial en lab_cambio. Se para si hay retenciones confirmadas: no se borra lo que ha hecho una persona.
set local lock_timeout = '10s';
do $$ declare n bigint; begin
  if to_regclass('public.lab_retencion_confirmada') is not null then
    execute 'select count(*) from public.lab_retencion_confirmada' into n;
    if n > 0 then raise exception 'NOM2d: hay % retenciones confirmadas. No se quita.', n; end if;
  end if;
end $$;
drop function if exists public.nom_confirmar(uuid, int, int, jsonb);
drop function if exists public.nom_confirmar_ver(uuid, int, int);
drop function if exists public._nom_sueldo_trozos(uuid, uuid, boolean, date, date);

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
      'contrato', case when s.contrato is not null then
                    -- LAB9b: si se transformó después de este mes, aquí va la clave que tenía; si fue a mitad de mes, se dice.
                    (select case when (s.k ->> 'clave_desde')::date > f.pri and (s.k ->> 'clave_desde')::date <= f.ult
                                 then jsonb_build_object('clave_desde', s.k -> 'clave_desde') else '{}'::jsonb end
                            || jsonb_build_object('clave', case when (s.k ->> 'clave_desde')::date > f.ult then s.k -> 'clave_anterior' else s.k -> 'clave' end) from fechas f)
                    || jsonb_build_object('numero', s.k -> 'numero', 'fecha_alta', s.k -> 'fecha_alta', 'fecha_fin_prevista', s.k -> 'fecha_fin_prevista',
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
create or replace function public._nom_motor() returns text language sql immutable set search_path = public as $$ select 'nom2c-1'::text $$;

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

drop function if exists public._nom_mes_anterior(uuid, int, int);
drop table if exists public.lab_retencion_confirmada;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
