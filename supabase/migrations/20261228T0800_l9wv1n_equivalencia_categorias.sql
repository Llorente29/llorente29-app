-- LAB · LABORAL · emparejar las categorías de Cegid con las del boletín.
-- cambia: public._lab_convenio_tablas(uuid,text,text,date,date) · prueba: supabase/staging/sql/20261228_l9wv1n_equivalencias_prueba.sql
-- cambia: public.lab_convenio_comparar(uuid) · prueba: supabase/staging/sql/20261228_l9wv1n_equivalencias_prueba.sql
-- cambia: public.lab_convenio_vigente · prueba: supabase/staging/sql/20261228_l9wv1n_equivalencias_prueba.sql
--
--   · Cegid llama «208» a lo que el boletín llama «III C». Una persona dice qué categoría es cada una; aquí se guarda, por despacho y convenio, con quién y cuándo.
--   · No se cambia ningún contrato ni ningún sueldo: cada persona se queda con su categoría. Al leer una tabla que no la tiene, se busca la emparejada.
--   · Una tabla que sí la tiene (la de Cegid) se lee como siempre: la pareja no le afecta.
--   · Quitar la pareja deja todo como estaba.
-- Vuelta atrás: supabase/vuelta-atras/20261228T0800_l9wv1n_equivalencia_categorias.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_convenio_version') is null then raise exception 'Las equivalencias necesitan antes NOM1c (20261227T2200_ktfpzm).'; end if;
end $$;

select public._respaldar_funcion('public._lab_convenio_tablas(uuid,text,text,date,date)', '20261228T0800');
select public._respaldar_funcion('public.lab_convenio_comparar(uuid)', '20261228T0800');

create table if not exists public.lab_convenio_equivalencia (
  account_id       uuid not null references public.accounts(id) on delete cascade,
  convenio_codigo  text not null check (btrim(convenio_codigo) <> ''),
  categoria        text not null check (btrim(categoria) <> '' and categoria <> '*'),
  categoria_nombre text,
  categoria_nueva  text not null check (btrim(categoria_nueva) <> '' and categoria_nueva <> '*'),
  decidido_por     uuid,
  decidido_at      timestamptz not null default now(),
  -- Una por cada forma de llamarla: la de 2026 y la de 2027 pueden llamar distinto a la misma.
  primary key (account_id, convenio_codigo, categoria, categoria_nueva),
  check (categoria <> categoria_nueva)
);
comment on table public.lab_convenio_equivalencia is 'Qué categoría de otra tabla del mismo convenio es cada categoría (Cegid «208» = boletín «III C»). La decide una persona (lab_convenio_emparejar).';
alter table public.lab_convenio_equivalencia enable row level security;
revoke all on public.lab_convenio_equivalencia from anon, authenticated;
grant select on public.lab_convenio_equivalencia to authenticated;
grant select, insert, update, delete on public.lab_convenio_equivalencia to service_role;
drop policy if exists lab_convenio_equivalencia_read on public.lab_convenio_equivalencia;
create policy lab_convenio_equivalencia_read on public.lab_convenio_equivalencia for select to authenticated
  using (public.current_user_ve_laboral(account_id) or public._lab_en_cuenta(account_id, 1));

-- Cómo se llama una categoría en una tabla: la suya si la tiene; si no, la emparejada que sí tenga; si no hay, la suya.
create or replace function public._lab_convenio_categoria(p_version uuid, p_categoria text) returns text
language sql stable set search_path = public as $$
  select case when exists (select 1 from public.lab_convenio_importe i where i.version_id = p_version and i.categoria = p_categoria) then p_categoria
    else coalesce((select q.categoria_nueva from public.lab_convenio_version v
                     join public.lab_convenio_equivalencia q on q.account_id = v.account_id and q.convenio_codigo = v.convenio_codigo and q.categoria = p_categoria
                    where v.id = p_version and exists (select 1 from public.lab_convenio_importe i where i.version_id = v.id and i.categoria = q.categoria_nueva)
                    order by q.decidido_at desc, q.categoria_nueva limit 1), p_categoria) end
$$;
revoke all on function public._lab_convenio_categoria(uuid, text) from public, anon, authenticated;
grant execute on function public._lab_convenio_categoria(uuid, text) to service_role;

-- p_parejas: [{categoria, nueva, antes}]. «antes»: la que la pantalla enseñaba. Sin «nueva», se quita «antes». Lo que no venga se queda. O entran todas o ninguna.
create or replace function public.lab_convenio_emparejar(p_convenio text, p_parejas jsonb) returns jsonb
language plpgsql security definer set search_path = public set jit = off as $$
declare v_acc uuid := public._cuenta_activa(); v_faltan jsonb := '[]'; x record; v_puestas int := 0; v_quitadas int := 0; v_n int;
begin
  if v_acc is null or not public._lab_concepto_puede(v_acc, 2) then raise exception 'NO_AUTORIZADO' using errcode = '42501'; end if;
  if not exists (select 1 from public.lab_convenio_version v where v.account_id = v_acc and v.convenio_codigo = p_convenio) then raise exception 'NO_EXISTE' using errcode = '22023'; end if;
  if coalesce(jsonb_typeof(p_parejas), '') <> 'array' then raise exception 'PAREJAS_MAL' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('lab_convenio:' || v_acc::text, 0));
  for x in select btrim(t ->> 'categoria') as categoria, nullif(btrim(t ->> 'nueva'), '') as nueva, nullif(btrim(t ->> 'antes'), '') as antes from jsonb_array_elements(p_parejas) t loop
    if x.nueva is not null and (x.nueva = x.categoria or not exists (select 1 from public.lab_convenio_version v join public.lab_convenio_importe i on i.version_id = v.id
         where v.account_id = v_acc and v.convenio_codigo = p_convenio and i.categoria = x.nueva and i.categoria <> '*')) then
      v_faltan := v_faltan || jsonb_build_object('campo', 'parejas', 'mensaje', 'La categoría «' || x.nueva || '» no está en las tablas de este convenio.');
    elsif coalesce(x.categoria, '') in ('', '*') or (x.nueva is not null and not exists (select 1 from public.lab_convenio_version v join public.lab_convenio_importe i on i.version_id = v.id
         where v.account_id = v_acc and v.convenio_codigo = p_convenio and i.categoria = x.categoria)) then
      v_faltan := v_faltan || jsonb_build_object('campo', 'parejas', 'mensaje', 'La categoría «' || coalesce(x.categoria, '') || '» no está en las tablas de este convenio.');
    end if;
  end loop;
  if v_faltan <> '[]' then return jsonb_build_object('ok', false, 'faltan', v_faltan); end if;
  for x in select btrim(t ->> 'categoria') as categoria, nullif(btrim(t ->> 'nueva'), '') as nueva, nullif(btrim(t ->> 'antes'), '') as antes from jsonb_array_elements(p_parejas) t loop
    if x.nueva is null then
      delete from public.lab_convenio_equivalencia q where q.account_id = v_acc and q.convenio_codigo = p_convenio and q.categoria = x.categoria and q.categoria_nueva = x.antes;
      get diagnostics v_n = row_count; v_quitadas := v_quitadas + v_n;
    else
      -- Se sustituye la que se enseñaba y las que convivan con la nueva en alguna tabla. Las de tablas que llaman de otra manera se quedan.
      delete from public.lab_convenio_equivalencia q where q.account_id = v_acc and q.convenio_codigo = p_convenio and q.categoria = x.categoria and q.categoria_nueva <> x.nueva
         and (q.categoria_nueva = x.antes or exists (select 1 from public.lab_convenio_version v
               join public.lab_convenio_importe a on a.version_id = v.id and a.categoria = q.categoria_nueva
               join public.lab_convenio_importe b on b.version_id = v.id and b.categoria = x.nueva
              where v.account_id = v_acc and v.convenio_codigo = p_convenio));
      insert into public.lab_convenio_equivalencia (account_id, convenio_codigo, categoria, categoria_nombre, categoria_nueva, decidido_por)
      values (v_acc, p_convenio, x.categoria,
        (select i.categoria_nombre from public.lab_convenio_version v join public.lab_convenio_importe i on i.version_id = v.id
          where v.account_id = v_acc and v.convenio_codigo = p_convenio and i.categoria = x.categoria and i.categoria_nombre is not null order by v.desde desc limit 1),
        x.nueva, auth.uid())
      on conflict (account_id, convenio_codigo, categoria, categoria_nueva) do nothing;
      get diagnostics v_n = row_count; v_puestas := v_puestas + v_n;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'puestas', v_puestas, 'quitadas', v_quitadas);
end $$;
comment on function public.lab_convenio_emparejar(text, jsonb) is 'Guarda o quita qué categoría de las tablas de un convenio es cada una. No cambia contratos ni sueldos.';
revoke all on function public.lab_convenio_emparejar(text, jsonb) from public, anon;
grant execute on function public.lab_convenio_emparejar(text, jsonb) to authenticated, service_role;

-- Lo que leen el cálculo, la comparación, la ficha y el alta: como en NOM1c, buscando además la emparejada.
create or replace function public._lab_convenio_tablas(p_account uuid, p_codigo text, p_categoria text, p_desde date, p_hasta date) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('codigo', v.convenio_codigo, 'categoria', p_categoria, 'desde', v.desde, 'hasta', v.fin, 'origen', v.origen, 'desde_supuesto', v.desde_supuesto,
      'grupo', (select min(f.grupo_cotizacion) from public.lab_convenio_importe f where f.version_id = v.id and f.categoria = q.cat),
      'importes', (select coalesce(jsonb_agg(jsonb_build_object('concepto', f.concepto_codigo, 'nombre', f.concepto_nombre, 'importe', f.importe::text, 'unidad', f.unidad, 'meses', f.meses) order by f.concepto_codigo), '[]')
                     from public._lab_convenio_filas(v.id) f where f.categoria = q.cat and f.cada_mes),
      'pagas', (select coalesce(jsonb_agg(jsonb_build_object('nombre', p.nombre, 'conceptos', p.conceptos, 'dias', p.dias, 'prorratea', p.prorratea) order by p.orden), '[]') from public.lab_convenio_paga p where p.version_id = v.id),
      'antiguedad', (select jsonb_build_object('tipo', r.valor -> 'tipo', 'tramos', coalesce(r.valor -> 'tramos', '[]'), 'cuenta', r.valor -> 'cuenta') from public.lab_convenio_regla r where r.version_id = v.id and r.clave = 'antiguedad')
    ) order by v.desde), '[]')
    from (select x.*, least(x.hasta, lead(x.desde) over (order by x.desde) - 1) as fin
            from public.lab_convenio_version x where x.account_id = p_account and x.convenio_codigo = p_codigo and x.estado = 'vigente') v
   cross join lateral (select public._lab_convenio_categoria(v.id, p_categoria) as cat) q
   where v.desde <= p_hasta and (v.fin is null or v.fin >= p_desde)
$$;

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
    select g.id, g.name, g.company_id, g.contrato, g.categoria, l.nombre, nullif(u.cat, g.categoria) as categoria_nueva, g.coef, round(t.anual * g.coef, 2) as antes, round(l.anual * g.coef, 2) as luego, case when s.con_base and not s.sin_confirmar then round(s.anual, 2) end as cobra,
           case when nullif(btrim(g.categoria), '') is null then 'sin_categoria' when l.categoria is null then 'categoria_desconocida' when g.coef is null then 'sin_jornada' when l.anual is null then 'no_se_calcula'
                when s.con_base and s.sin_confirmar then 'sueldo_sin_confirmar' when s.con_base is not true and t.anual is null then 'sin_tabla_antes' end as falta
      from gente g
      -- Cómo se llama su categoría en cada una de las dos tablas: la suya o, si no está, la que alguien emparejó.
      cross join lateral (select public._lab_convenio_categoria(a.id, g.categoria) as cat) w
      cross join lateral (select public._lab_convenio_categoria(n.id, g.categoria) as cat) u
      left join antes t on t.categoria = w.cat left join luego l on l.categoria = u.cat left join sueldo s on s.contrato = g.contrato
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
    'filas', coalesce(jsonb_agg(jsonb_build_object('employee_id', c.id, 'nombre', c.name, 'empresa', c.company_id, 'contrato_id', c.contrato, 'categoria', c.categoria, 'categoria_nombre', c.nombre, 'categoria_nueva', c.categoria_nueva, 'jornada', c.coef,
      'antes', c.antes, 'luego', c.luego, 'cobra', c.cobra, 'sube', c.sube, 'absorbe', c.absorbe, 'falta', c.falta) order by c.falta nulls last, c.sube desc nulls last, c.name), '[]')) into r from cuentas c;
  return jsonb_build_object('version', n.id, 'codigo', n.convenio_codigo, 'nombre', n.nombre, 'desde', n.desde, 'antes', a.id, 'antes_desde', a.desde,
    -- Los meses ya pasados que habría que pagar. Lo que suman lo calcula NOM4.
    'atrasos_desde', case when n.desde < date_trunc('month', v_hoy)::date then n.desde end,
    'categorias', (select coalesce(jsonb_agg(jsonb_build_object('categoria', coalesce(t.categoria, l.categoria), 'nombre', coalesce(l.nombre, t.nombre), 'antes', t.anual, 'luego', l.anual) order by coalesce(t.categoria, l.categoria)), '[]')
                     from public._lab_convenio_anual(v_acc, a.id) t full join public._lab_convenio_anual(v_acc, n.id) l on l.categoria = t.categoria where t.anual is distinct from l.anual),
    'dudas', to_jsonb(public._lab_convenio_dudas(n.id))) || r;
end $$;

create or replace view public.lab_convenio_vigente with (security_invoker = true) as
  with hoy as (
    select distinct on (v.account_id, v.convenio_codigo) v.id, v.account_id, v.convenio_codigo, v.hasta < (now() at time zone 'Europe/Madrid')::date as acabada
      from public.lab_convenio_version v where v.account_id is not null and v.estado = 'vigente' and v.desde <= (now() at time zone 'Europe/Madrid')::date
     order by v.account_id, v.convenio_codigo, v.desde desc
  ), filas as not materialized (
    select h.account_id, h.convenio_codigo, h.acabada, i.* from hoy h join public.lab_convenio_importe i on i.version_id = h.id where i.categoria <> '*' and i.cada_mes
    union all
    select h.account_id, h.convenio_codigo, h.acabada, i.version_id, c.categoria, c.categoria_nombre, c.grupo_profesional, c.grupo_cotizacion, i.concepto_codigo, i.concepto_nombre, i.importe, i.unidad, i.cada_mes,
           i.meses, i.modo_pago, i.pagina, i.duda
      from hoy h join public.lab_convenio_importe i on i.version_id = h.id and i.categoria = '*' and i.cada_mes
      join (select x.version_id, x.categoria, min(x.categoria_nombre) as categoria_nombre, min(x.grupo_profesional) as grupo_profesional, min(x.grupo_cotizacion) as grupo_cotizacion
              from public.lab_convenio_importe x where x.categoria <> '*' group by x.version_id, x.categoria) c on c.version_id = h.id
     where not exists (select 1 from public.lab_convenio_importe y where y.version_id = h.id and y.categoria = c.categoria and y.concepto_codigo = i.concepto_codigo)
  ), todas as (
    select * from filas
    union all
    -- La categoría emparejada que la tabla de hoy no tiene: sale con su nombre de siempre y lo que cobra la suya de ahora.
    select f.account_id, f.convenio_codigo, f.acabada, f.version_id, q.categoria, coalesce(q.categoria_nombre, q.categoria), f.grupo_profesional, f.grupo_cotizacion, f.concepto_codigo, f.concepto_nombre,
           f.importe, f.unidad, f.cada_mes, f.meses, f.modo_pago, f.pagina, f.duda
      from filas f join public.lab_convenio_equivalencia q on q.account_id = f.account_id and q.convenio_codigo = f.convenio_codigo and q.categoria_nueva = f.categoria
     where not exists (select 1 from public.lab_convenio_importe y where y.version_id = f.version_id and y.categoria = q.categoria)
       and not exists (select 1 from public.lab_convenio_equivalencia z join public.lab_convenio_importe w on w.version_id = f.version_id and w.categoria = z.categoria_nueva
                        where z.account_id = q.account_id and z.convenio_codigo = q.convenio_codigo and z.categoria = q.categoria
                          and (z.decidido_at, q.categoria_nueva) > (q.decidido_at, z.categoria_nueva))
  )
  select f.account_id, f.convenio_codigo, f.categoria, f.categoria_nombre, f.concepto_codigo, f.concepto_nombre, f.grupo_cotizacion,
         case when f.acabada then null
              when f.unidad = 'dia' then round(f.importe * 30, 2)
              when f.unidad = 'anio' then round(f.importe / (12 + (select coalesce(sum(p.dias), 0) / 30.0 from public.lab_convenio_paga p where p.version_id = f.version_id)), 2)
              when f.unidad = 'hora' then null
              else f.importe end as importe,
         coalesce(f.modo_pago, case f.unidad when 'paga' then 'Paga' end) as modo_pago, f.version_id
    from todas f;

-- La tabla nueva, a la puerta de los permisos, como las de NOM1c.
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
  if to_regprocedure('public._acc_politica_poner(text)') is not null then
    perform public._acc_politica_poner(r.recurso) from public.conta_acceso_recurso r where r.tipo = 'tabla' and r.propia and r.recurso = 'lab_convenio_equivalencia';
  end if;
end $$;
