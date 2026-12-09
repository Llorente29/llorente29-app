-- supabase/migrations/20261216T0410_e6an_analitica_meses.sql
--
-- E6an · La pestaña «Analítica» de Listados › Analítica › Análisis (maqueta E6, estados 6 y 7): el resultado por local y
-- por marca, mes a mes, con lo que se lleva cada cosa. conta_informe_cliente (E6d) da la analítica de UN mes y solo
-- ingresos, gastos y personal; la pestaña necesita además la materia prima, el alquiler y las comisiones de cada local, y
-- los 24 meses (los 12 hasta el mes y los 12 del año anterior) para la evolución y el «frente al año pasado».
--
-- Una función nueva que SOLO LEE (security invoker, con la RLS de quien lee). No cambia ninguna tabla ni ninguna función
-- que ya exista. Lee los mismos apuntes que el informe (_conta_informe_apuntes, sin regularización ni cierre) y aplica
-- la misma regla de lo común: solo es «común» si la empresa tiene regla de reparto (allocation_rule) que sume 100 el
-- último día del mes; si no, «común sin repartir» (Julio, 08/12: «Común (sin repartir entre locales)»).
--
-- Por cada eje (local, marca), cada fila (un local, lo común, lo común sin repartir, lo sin asignar) y cada mes:
--   ingresos       grupo 7 (haber − debe)
--   materia_prima  60 y 61 (compras y variación de existencias)
--   personal       64
--   alquiler       621
--   comisiones     623 (plataformas y otros servicios: lo que es de cada plataforma lo separa conta_informe_plataformas)
--   otros          el resto del grupo 6
--   resultado      ingresos − todo el grupo 6
-- y, para saber desde cuándo se puede comparar, el primer mes de la ventana con algún apunte con local (o con marca).
--
-- Vuelta atrás: supabase/vuelta-atras/20261216T0410_e6an_analitica_meses.down.sql

create or replace function public.conta_analitica_meses(p_company uuid, p_mes date)
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_mes     date := date_trunc('month', p_mes)::date;
  v_hasta   date := (date_trunc('month', p_mes) + interval '1 month' - interval '1 day')::date;
  v_desde   date := (date_trunc('month', p_mes) - interval '23 months')::date;
  v_reparto boolean;
  v_filas   jsonb;
  v_local   date;
  v_marca   date;
begin
  if p_mes is null then raise exception 'Falta el mes.' using errcode = '22023'; end if;
  if not exists (select 1 from public.company where id = p_company) then
    raise exception 'No ves esa empresa.' using errcode = '42501';
  end if;

  -- La misma regla que conta_informe_cliente: lo común solo es común si hay con qué repartirlo.
  select coalesce(sum(r.pct), 0) = 100 into v_reparto from public.allocation_rule r
   where r.company_id = p_company and v_hasta between r.valid_from and coalesce(r.valid_to, v_hasta);

  with b as (
    select a.tc, a.mes, a.location_id, a.brand_id, a.is_common, a.debe, a.haber
      from public._conta_informe_apuntes(p_company, v_desde, v_hasta) a
     where a.tc ~ '^[67]' and a.clase not in ('regularizacion', 'cierre')
  ), dim as (
    select 'local' as eje, b.location_id as id,
           case when b.location_id is not null then 'asignado' when b.is_common and v_reparto then 'comun'
                when b.is_common then 'comun_sin_repartir' else 'sin_asignar' end as tipo, b.mes, b.tc, b.debe, b.haber from b
    union all
    select 'marca', b.brand_id, case when b.brand_id is not null then 'asignado' else 'sin_asignar' end, b.mes, b.tc, b.debe, b.haber from b
  ), agg as (
    select d.eje, d.id, d.tipo, d.mes,
           round(coalesce(sum(d.haber - d.debe) filter (where d.tc like '7%'), 0), 2) as ingresos,
           round(coalesce(sum(d.debe - d.haber) filter (where d.tc like '60%' or d.tc like '61%'), 0), 2) as materia_prima,
           round(coalesce(sum(d.debe - d.haber) filter (where d.tc like '64%'), 0), 2) as personal,
           round(coalesce(sum(d.debe - d.haber) filter (where d.tc like '621%'), 0), 2) as alquiler,
           round(coalesce(sum(d.debe - d.haber) filter (where d.tc like '623%'), 0), 2) as comisiones,
           round(coalesce(sum(d.debe - d.haber) filter (where d.tc like '6%'), 0), 2) as gastos
      from dim d group by d.eje, d.id, d.tipo, d.mes
  )
  select (select min(a.mes) from agg a where a.eje = 'local' and a.tipo = 'asignado' and (a.ingresos <> 0 or a.gastos <> 0)),
         (select min(a.mes) from agg a where a.eje = 'marca' and a.tipo = 'asignado' and (a.ingresos <> 0 or a.gastos <> 0)),
         coalesce(jsonb_agg(jsonb_build_object(
           'eje', a.eje, 'id', a.id, 'tipo', a.tipo,
           'nombre', case a.tipo when 'comun' then 'Común' when 'comun_sin_repartir' then 'Común sin repartir' when 'sin_asignar' then 'Sin asignar'
                                 else coalesce(lo.name, br.name) end,
           'mes', to_char(a.mes, 'YYYY-MM'), 'ingresos', a.ingresos, 'materia_prima', a.materia_prima, 'personal', a.personal,
           'alquiler', a.alquiler, 'comisiones', a.comisiones,
           'otros', round(a.gastos - a.materia_prima - a.personal - a.alquiler - a.comisiones, 2),
           'resultado', round(a.ingresos - a.gastos, 2))
         order by a.eje, a.mes, case a.tipo when 'asignado' then 0 when 'comun' then 1 when 'comun_sin_repartir' then 2 else 3 end, coalesce(lo.name, br.name))
           filter (where a.ingresos <> 0 or a.gastos <> 0), '[]')
    into v_local, v_marca, v_filas
    from agg a
    left join public.locations lo on a.eje = 'local' and lo.id = a.id
    left join public.brand br on a.eje = 'marca' and br.id = a.id;

  return jsonb_build_object(
    'mes', to_char(v_mes, 'YYYY-MM'), 'desde', to_char(v_desde, 'YYYY-MM'), 'comun_se_reparte', v_reparto,
    'primer_mes_con_local', to_char(v_local, 'YYYY-MM'), 'primer_mes_con_marca', to_char(v_marca, 'YYYY-MM'),
    'filas', v_filas);
end;
$$;
comment on function public.conta_analitica_meses(uuid, date) is
  'E6an. Para la pestaña «Analítica» de Análisis: por local y por marca, los 24 meses hasta el mes dado (los 12 del año y los 12 del anterior), ingresos (7), materia prima (60 y 61), personal (64), alquiler (621), comisiones (623), otros gastos y resultado; con lo común (solo si hay regla de reparto que sume 100; si no, «común sin repartir») y lo sin asignar aparte, y el primer mes con local y con marca. Los mismos apuntes que conta_informe_cliente. Solo lee; con la RLS de quien lee.';
revoke all on function public.conta_analitica_meses(uuid, date) from public, anon;
grant execute on function public.conta_analitica_meses(uuid, date) to authenticated;
