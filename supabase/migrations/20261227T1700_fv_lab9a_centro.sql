-- cambia: lab_vencimientos(date,date) · prueba: supabase/staging/sql/20261227_fv_lab9a_prueba.sql
--
-- LAB9a · La lista de vencimientos dice además el CENTRO de cada contrato (la pantalla filtra por centro, como Cegid).
--   · Solo cambia la función de lectura lab_vencimientos (misma firma, mismos permisos). No toca tablas ni datos.
set local lock_timeout = '10s';

-- La de antes, guardada para la vuelta atrás.
select public._respaldar_funcion('public.lab_vencimientos(date,date)', '20261227T1700_fv_lab9a_centro');

create or replace function public.lab_vencimientos(p_desde date default null, p_hasta date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_acc uuid := public._cuenta_activa();
  v_hoy date := coalesce(p_desde, (now() at time zone 'Europe/Madrid')::date);
  v_hasta date;
  v_libre boolean;
  r jsonb;
begin
  if v_acc is null then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  v_libre := public._acc_libre() and public.current_user_is_admin_of(v_acc);
  if not (v_libre or public._lab_en_cuenta(v_acc, 1))
     or not exists (select 1 from public.accounts a where a.id = v_acc and a.product_brand is not null) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  v_hasta := least(coalesce(p_hasta, v_hoy + 60), v_hoy + 366);

  with gente as (
    -- La baja la dice el contrato. Una ficha activa con fecha de fin sigue saliendo, con «baja prevista».
    select e.id, e.name, e.company_id, e.end_date from public.employees e
     where e.account_id = v_acc and e.active
       and (v_libre or public._acc_ve_empresa(e.company_id))
  ), actual as (
    -- TODOS los contratos abiertos (Cegid puede dejar varios por ficha). «ultimo»: el que mira _lab_alta_falta_de.
    select k.id, k.employee_id, k.numero, k.clave, k.motivo_temporal, k.fecha_alta as alta,
           k.fecha_fin_prevista as fin, k.periodo_prueba_dias as prueba, k.origen, k.created_at,
           (k.fecha_fin_prevista is not null and coalesce(k.clave, '') !~ '^[123]') as tiene_fin,
           row_number() over (partition by k.employee_id order by k.fecha_alta desc nulls last, k.created_at desc) = 1 as ultimo,
           g.name as persona, g.company_id, g.end_date as baja_prevista
      from public.lab_contrato k
      join gente g on g.id = k.employee_id
     where k.account_id = v_acc and k.fecha_baja is null
  ), maximo as (
    -- Hasta cuándo puede durar: por producción imprevisible 6 meses (12 si lo dice el convenio), previsible 90 días, formativo según modalidad.
    select a.id, case when m.unidad = 'meses' then m.valor end as meses, case when m.unidad = 'dias' then m.valor end as dias, m.estado,
           case when m.unidad = 'dias' then a.alta + m.valor::int - 1 else (a.alta + make_interval(months => m.valor::int))::date - 1 end as fecha
      from actual a
      cross join lateral (
        select x.valor, x.unidad, x.estado from public.lab_regla x
         where x.desde <= a.alta and (x.hasta is null or x.hasta >= a.alta)
           and ((a.clave in ('402', '502') and a.motivo_temporal is distinct from 'previsible' and x.clave = 'temporal_produccion_max_meses' and x.ambito = '{}'::jsonb)
             or (a.clave in ('402', '502') and a.motivo_temporal = 'previsible' and x.clave = 'temporal_previsible_max_dias_anio' and x.ambito = '{}'::jsonb)
             or (a.clave in ('421', '521') and x.clave = 'formativo_max_meses' and x.ambito = '{"modalidad": "alternancia"}'::jsonb)
             or (a.clave in ('420', '520') and x.clave = 'formativo_max_meses' and x.ambito = '{"modalidad": "practica"}'::jsonb))
         limit 1) m
     where a.alta is not null
  ), preaviso as (
    -- Fin de un contrato de más de un año: hay que avisar unos días antes.
    select a.id, a.fin - p.valor::int as fecha, p.estado
      from actual a
      cross join lateral (
        select x.valor, x.estado from public.lab_regla x
         where x.clave = 'preaviso_fin_contrato_dias' and x.ambito = '{"duracion_min_meses": 12}'::jsonb and x.desde <= a.fin and (x.hasta is null or x.hasta >= a.fin) limit 1) p
     where a.tiene_fin and a.alta is not null and a.fin >= (a.alta + interval '1 year')::date
  ), produccion as (
    -- El último contrato abierto por producción de cada persona.
    select distinct on (employee_id) id, employee_id, alta, fin from actual
     where clave in ('402', '502') and alta is not null order by employee_id, alta desc, created_at desc
  ), encadenado as (
    -- El primer día en que pasaría de 18 meses dentro de 24. Se cuentan días distintos (dos contratos solapados no suman doble)
    -- y tiene que haber un contrato anterior dentro de esos 24 meses.
    select a.id, z.fecha, t.estado
      from produccion a
      cross join lateral (
        select mx.valor::int as meses, vt.valor::int as ventana, mx.estado
          from public.lab_regla mx, public.lab_regla vt
         where mx.clave = 'encadenado_max_meses' and mx.ambito = '{}'::jsonb and mx.desde <= v_hoy and (mx.hasta is null or mx.hasta >= v_hoy)
           and vt.clave = 'encadenado_ventana_meses' and vt.ambito = '{}'::jsonb and vt.desde <= v_hoy and (vt.hasta is null or vt.hasta >= v_hoy)
         limit 1) t
      cross join lateral (
        -- Los anteriores, hasta la víspera del de ahora. De paso, descarta a quien no puede llegar.
        select range_agg(daterange(c.fecha_alta, least(coalesce(c.fecha_baja, c.fecha_fin_prevista, a.alta - 1), a.alta - 1), '[]')) as dias
          from public.lab_contrato c
         where c.account_id = v_acc and c.employee_id = a.employee_id and c.id <> a.id and c.clave in ('402', '502') and c.fecha_alta < a.alta
           and coalesce(c.fecha_baja, c.fecha_fin_prevista, a.alta - 1) >= greatest(c.fecha_alta, (a.alta - make_interval(months => t.ventana))::date + 1)) antes
      cross join lateral (
        select s.d::date as fecha
          from generate_series(a.alta::timestamp, least(v_hasta, a.alta + 730)::timestamp, interval '1 day') s(d)
          cross join lateral (select datemultirange(daterange((s.d - make_interval(months => t.ventana))::date + 1, s.d::date, '[]')) as v) w
         where antes.dias && w.v
           and (select sum(upper(x) - lower(x))
                  from unnest((antes.dias + datemultirange(daterange(a.alta,
                        case when a.fin is null or a.fin < v_hoy then s.d::date else least(a.fin, s.d::date) end, '[]'))) * w.v) x)
               > s.d::date - (s.d - make_interval(months => t.meses))::date
         order by s.d limit 1) z
     where antes.dias is not null
       and (select sum(upper(x) - lower(x)) from unnest(antes.dias) x) + (least(v_hasta, coalesce(a.fin, v_hasta), a.alta + 730) - a.alta + 1) > t.meses * 30
  ), filas as (
    -- Terminó y sigue de alta
    select 'terminado' as clase, a.id as contrato_id, a.fin as fecha, null::date as limite, false as sin_contrastar, '{}'::jsonb as detalle
      from actual a where a.tiene_fin and a.fin < v_hoy
    union all
    -- Fin de contrato (con su último día para avisar)
    select 'fin_contrato', a.id, a.fin, p.fecha, coalesce(p.estado = 'sin_contrastar', false),
           jsonb_strip_nulls(jsonb_build_object('es_maximo', case when m.fecha = a.fin then true end,
                                                'maximo', case when m.fecha > a.fin then m.fecha end))
      from actual a
      left join preaviso p on p.id = a.id
      left join maximo m on m.id = a.id
     where a.tiene_fin and a.fin >= v_hoy and a.fin <= v_hasta
    union all
    -- Llega a la duración máxima (si el fin previsto no llega antes)
    select 'duracion_maxima', a.id, m.fecha, null, m.estado = 'sin_contrastar',
           jsonb_strip_nulls(jsonb_build_object('max_meses', m.meses, 'max_dias', m.dias, 'fin_previsto', case when a.tiene_fin then a.fin end))
      from actual a join maximo m on m.id = a.id
     where m.fecha <= v_hasta and (not a.tiene_fin or a.fin > m.fecha)
    union all
    select 'encadenado', a.id, c.fecha, null, c.estado = 'sin_contrastar', '{}'::jsonb
      from actual a join encadenado c on c.id = a.id
    union all
    -- Fin de la prueba: se ve 15 días antes
    select 'prueba', a.id, a.alta + a.prueba - 1, null, false, jsonb_build_object('dias_prueba', a.prueba)
      from actual a
     where a.prueba > 0 and a.alta is not null and a.alta + a.prueba - 1 >= v_hoy and a.alta + a.prueba - 1 <= least(v_hoy + 15, v_hasta)
    union all
    -- Alta hecha en Sumied sin lo que pide la Seguridad Social
    select 'alta_incompleta', a.id, coalesce(a.alta, (a.created_at at time zone 'Europe/Madrid')::date), null, false, jsonb_build_object('falta', f.falta)
      from actual a
      cross join lateral (select public._lab_alta_falta_de(a.employee_id) -> 'seguridad_social' as falta) f
     where a.ultimo and a.origen = 'sumied' and (a.alta is null or a.alta <= v_hoy + 7) and jsonb_array_length(f.falta) > 0
  ), con_todo as (
    select f.clase || ':' || f.contrato_id as clave, f.clase, f.fecha, f.limite,
           case when f.limite >= v_hoy then f.limite else f.fecha end as orden,
           a.employee_id, a.persona, a.company_id, co.legal_name as empresa, a.numero, a.clave as contrato_clave,
           resp.user_id as responsable_id, resp.nombre as responsable,
           cen.id as centro_id, cen.name as centro,
           f.sin_contrastar, f.detalle || jsonb_strip_nulls(jsonb_build_object('baja_prevista', a.baja_prevista)) as detalle,
           case when v.fecha = f.fecha then jsonb_build_object('nota', v.nota, 'en', v.visto_en,
             'por', (select up.display_name from public.user_profiles up where up.user_id = v.visto_por and up.account_id = v_acc limit 1)) end as visto
      from filas f
      join actual a on a.id = f.contrato_id
      left join public.company co on co.id = a.company_id and co.account_id = v_acc
      -- El centro de la última condición del contrato.
      left join lateral (
        select l.id, l.name from public.lab_contrato_condicion cc
          join public.locations l on l.id = cc.location_id and l.account_id = v_acc
         where cc.account_id = v_acc and cc.contrato_id = a.id
         order by cc.vigente_desde desc limit 1) cen on true
      -- Quién lo lleva: lo mismo que «Todas las empresas» (el de laboral y, si no hay, el general).
      left join lateral (
        select cr.user_id, coalesce(nullif(up.display_name, ''), 'Sin nombre') as nombre
          from public.conta_despacho_empresa d
          join public.conta_crm_cliente_responsable cr on cr.account_id = d.account_id and cr.party_id = d.party_id
                                                      and cr.estado = 'vigente' and cr.area in ('laboral', 'general')
          join public.user_profiles up on up.user_id = cr.user_id and up.account_id = cr.account_id
         where d.account_id = v_acc and d.company_id = a.company_id
         order by (cr.area = 'laboral') desc limit 1) resp on true
      left join public.lab_vencimiento_visto v on v.account_id = v_acc and v.clave = f.clase || ':' || f.contrato_id
  )
  select jsonb_build_object(
    'hoy', v_hoy, 'hasta', v_hasta,
    'filas', coalesce((select jsonb_agg(to_jsonb(c) order by (c.visto is not null), (c.clase <> 'terminado'), c.orden, c.persona, c.clase) from con_todo c), '[]'::jsonb),
    'contratos', (select count(*) from actual),
    'temporales', (select count(*) from actual a where a.tiene_fin or coalesce(a.clave, '') ~ '^[45]'),
    'temporales_sin_fin', (select count(*) from actual a where not a.tiene_fin and coalesce(a.clave, '') ~ '^[45]'),
    'empresas', (select count(*) from public.company c where c.account_id = v_acc and (v_libre or public._acc_ve_empresa(c.id))),
    'puede_marcar', v_libre or public._lab_en_cuenta(v_acc, 2)
  ) into r;
  return r;
end $$;
