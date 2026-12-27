-- cambia: conta_acceso_recurso · prueba: supabase/staging/sql/20261227_fv_lab9a_prueba.sql
--
-- LAB9a · LABORAL · Vencimientos de contratos de todas las empresas (spec: /mnt/project-files/laboral/ALT_LAB9_especificacion.md).
--   · AÑADE la tabla lab_vencimiento_visto, las funciones lab_vencimientos y lab_vencimiento_marcar, y dos reglas en lab_regla
--     (encadenado de contratos por producción: 18 meses en 24; «sin_contrastar»).
--   · No cambia contratos, fichas ni cuotas. No crea usuarios ni accesos. No manda nada.
--   · Permisos: solo la cuenta abierta y con marca. Sin límites, solo administradores (todas las empresas); con límites, Laboral ≥ 1
--     en cada empresa (≥ 2 para marcar «visto»). Un trabajador, 42501.
--   · No hay tabla que refrescar: lab_vencimientos lo calcula al pedirlo. LAB7b y LAB7d añadirán su rama a la misma función.
set local lock_timeout = '10s';

-- ═════════════════════════ 1 · Lo «visto» ═════════════════════════
-- clave = '<clase>:<contrato_id>'. Vale mientras la fecha sea la misma: si cambia, el vencimiento vuelve arriba.
create table if not exists public.lab_vencimiento_visto (
  account_id uuid not null references public.accounts(id) on delete cascade,
  clave      text not null,
  fecha      date not null,
  nota       text,
  visto_por  uuid,
  visto_en   timestamptz not null default now(),
  primary key (account_id, clave)
);
comment on table public.lab_vencimiento_visto is 'LAB9a (27/12/2026). Vencimientos marcados como vistos, con nota y quién. Solo se escribe y se lee por lab_vencimiento_marcar y lab_vencimientos.';
alter table public.lab_vencimiento_visto enable row level security;
revoke all on public.lab_vencimiento_visto from anon, authenticated;

-- ═════════════════════════ 2 · Las reglas del encadenado ═════════════════════════
insert into public.lab_regla (clave, ambito, valor, unidad, desde, hasta, norma, articulo, enlace, consultado, estado)
select * from (values
  ('encadenado_max_meses',     '{}'::jsonb, 18, 'meses', date '2022-03-31', null::date, 'Estatuto de los Trabajadores', 'art. 15.5',
   'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar'),
  ('encadenado_ventana_meses', '{}'::jsonb, 24, 'meses', date '2022-03-31', null::date, 'Estatuto de los Trabajadores', 'art. 15.5',
   'https://www.boe.es/buscar/act.php?id=BOE-A-2015-11430', date '2026-12-27', 'sin_contrastar')
) v(clave, ambito, valor, unidad, desde, hasta, norma, articulo, enlace, consultado, estado)
where not exists (select 1 from public.lab_regla r where r.clave = v.clave and r.ambito = v.ambito);

-- ═════════════════════════ 3 · La lista ═════════════════════════
-- p_desde es «hoy» (por defecto, el de Madrid) y p_hasta el horizonte (por defecto, 60 días). Lo pasado y sin resolver sale siempre.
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
    select e.id, e.name, e.company_id from public.employees e
     where e.account_id = v_acc and e.active and e.end_date is null
       and (v_libre or public._acc_ve_empresa(e.company_id))
  ), actual as (
    -- El contrato que rige: el último abierto de cada persona.
    select distinct on (k.employee_id) k.id, k.employee_id, k.numero, k.clave, k.motivo_temporal, k.fecha_alta as alta,
           k.fecha_fin_prevista as fin, k.periodo_prueba_dias as prueba, k.origen,
           (k.fecha_fin_prevista is not null and coalesce(k.clave, '') !~ '^[123]') as tiene_fin,
           g.name as persona, g.company_id
      from public.lab_contrato k
      join gente g on g.id = k.employee_id
     where k.account_id = v_acc and k.fecha_baja is null
     order by k.employee_id, k.fecha_alta desc nulls last, k.created_at desc
  ), maximo as (
    -- Hasta cuándo puede durar: por producción imprevisible 6 meses (12 si lo dice el convenio), formativo según modalidad.
    select a.id, m.valor as meses, m.estado, (a.alta + make_interval(months => m.valor::int))::date - 1 as fecha
      from actual a
      cross join lateral (
        select x.valor, x.estado from public.lab_regla x
         where x.desde <= a.alta and (x.hasta is null or x.hasta >= a.alta)
           and ((a.clave in ('402', '502') and a.motivo_temporal is distinct from 'previsible' and x.clave = 'temporal_produccion_max_meses' and x.ambito = '{}'::jsonb)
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
         where x.clave = 'preaviso_fin_contrato_dias' and x.desde <= a.fin and (x.hasta is null or x.hasta >= a.fin) limit 1) p
     where a.tiene_fin and a.alta is not null and a.fin >= (a.alta + interval '1 year')::date
  ), encadenado as (
    -- El primer día en que la persona pasaría de 18 meses con contratos por producción dentro de 24.
    select a.id, z.fecha, t.estado
      from actual a
      cross join lateral (
        select mx.valor::int as meses, vt.valor::int as ventana, mx.estado
          from public.lab_regla mx, public.lab_regla vt
         where mx.clave = 'encadenado_max_meses' and mx.desde <= v_hoy and (mx.hasta is null or mx.hasta >= v_hoy)
           and vt.clave = 'encadenado_ventana_meses' and vt.desde <= v_hoy and (vt.hasta is null or vt.hasta >= v_hoy)
         limit 1) t
      cross join lateral (
        select s.d::date as fecha
          from generate_series(a.alta::timestamp, least(v_hasta, a.alta + 730)::timestamp, interval '1 day') s(d)
         where (select coalesce(sum(greatest(0,
                        least(case when c.id = a.id
                                   then case when a.fin is null or a.fin < v_hoy then s.d::date else least(a.fin, s.d::date) end
                                   else least(coalesce(c.fecha_baja, c.fecha_fin_prevista, a.alta - 1), a.alta - 1) end, s.d::date)
                        - greatest(c.fecha_alta, (s.d - make_interval(months => t.ventana))::date + 1) + 1)), 0)
                  from public.lab_contrato c
                 where c.account_id = v_acc and c.employee_id = a.employee_id and c.clave in ('402', '502') and c.fecha_alta is not null)
               > s.d::date - (s.d - make_interval(months => t.meses))::date
         order by s.d limit 1) z
     where a.clave in ('402', '502') and a.alta is not null
       and exists (select 1 from public.lab_contrato c where c.account_id = v_acc and c.employee_id = a.employee_id
                    and c.id <> a.id and c.clave in ('402', '502') and c.fecha_alta < a.alta)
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
           jsonb_strip_nulls(jsonb_build_object('max_meses', m.meses, 'fin_previsto', case when a.tiene_fin then a.fin end))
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
    select 'alta_incompleta', a.id, a.alta, null, false, jsonb_build_object('falta', f.falta)
      from actual a
      cross join lateral (select public._lab_alta_falta_de(a.employee_id) -> 'seguridad_social' as falta) f
     where a.origen = 'sumied' and a.alta is not null and a.alta <= v_hoy + 7 and jsonb_array_length(f.falta) > 0
  ), con_todo as (
    select f.clase || ':' || f.contrato_id as clave, f.clase, f.fecha, f.limite,
           case when f.limite >= v_hoy then f.limite else f.fecha end as orden,
           a.employee_id, a.persona, a.company_id, co.legal_name as empresa, a.numero, a.clave as contrato_clave,
           resp.user_id as responsable_id, resp.nombre as responsable,
           f.sin_contrastar, f.detalle,
           case when v.fecha = f.fecha then jsonb_build_object('nota', v.nota, 'en', v.visto_en,
             'por', (select up.display_name from public.user_profiles up where up.user_id = v.visto_por and up.account_id = v_acc limit 1)) end as visto
      from filas f
      join actual a on a.id = f.contrato_id
      left join public.company co on co.id = a.company_id and co.account_id = v_acc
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
    'empresas', (select count(*) from public.company c where c.account_id = v_acc and (v_libre or public._acc_ve_empresa(c.id))),
    'puede_marcar', v_libre or public._lab_en_cuenta(v_acc, 2)
  ) into r;
  return r;
end $$;

-- ═════════════════════════ 4 · Visto ═════════════════════════
create or replace function public.lab_vencimiento_marcar(p_clave text, p_fecha date, p_nota text default null, p_visto boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_acc uuid := public._cuenta_activa();
  v_emp uuid;
begin
  if v_acc is null or p_fecha is null
     or coalesce(p_clave, '') !~ '^(terminado|fin_contrato|duracion_maxima|encadenado|prueba|alta_incompleta):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'DATOS_MAL_FORMADOS' using errcode = '22023';
  end if;
  select k.employee_id into v_emp from public.lab_contrato k where k.id = split_part(p_clave, ':', 2)::uuid and k.account_id = v_acc;
  if v_emp is null or not public._lab_alta_puede(v_emp, 2)
     or not exists (select 1 from public.accounts a where a.id = v_acc and a.product_brand is not null) then
    raise exception 'NO_AUTORIZADO' using errcode = '42501';
  end if;
  if not coalesce(p_visto, true) then
    delete from public.lab_vencimiento_visto where account_id = v_acc and clave = p_clave;
  else
    insert into public.lab_vencimiento_visto (account_id, clave, fecha, nota, visto_por)
    values (v_acc, p_clave, p_fecha, nullif(btrim(left(coalesce(p_nota, ''), 500)), ''), auth.uid())
    on conflict (account_id, clave) do update set fecha = excluded.fecha, nota = excluded.nota, visto_por = excluded.visto_por, visto_en = now();
  end if;
  return jsonb_build_object('ok', true, 'visto', coalesce(p_visto, true));
end $$;

revoke all on function public.lab_vencimientos(date, date), public.lab_vencimiento_marcar(text, date, text, boolean) from public, anon;
grant execute on function public.lab_vencimientos(date, date), public.lab_vencimiento_marcar(text, date, text, boolean) to authenticated, service_role;

-- La puerta de la API: quien tiene límites las llama con Laboral ≥ 1 (leer) y ≥ 2 (marcar).
insert into public.conta_acceso_recurso (tipo, recurso, modulo, apartado, nivel, origen)
values ('rpc', 'lab_vencimientos', 'personal', 'laboral', 1, 'mano'),
       ('rpc', 'lab_vencimiento_marcar', 'personal', 'laboral', 2, 'mano')
on conflict (tipo, recurso) do nothing;
