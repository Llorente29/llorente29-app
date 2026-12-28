-- NOM3b · LABORAL · la nómina de cada mes usa la retención de IRPF calculada. Esto es lo que le hace falta de la base: lo ya cobrado en el año y el modelo 145.
-- cambia: _nom_personas · prueba: supabase/staging/sql/20261228_gst6gx_nom3b_prueba.sql
-- cambia: _nom_motor · prueba: supabase/staging/sql/20261228_gst6gx_nom3b_prueba.sql
-- cambia: nom_confirmar · prueba: supabase/staging/sql/20261228_gst6gx_nom3b_prueba.sql
-- cambia: nom_confirmar_ver · prueba: supabase/staging/sql/20261228_gst6gx_nom3b_prueba.sql
-- cambia: lab_retencion_confirmada · prueba: supabase/staging/sql/20261228_gst6gx_nom3b_prueba.sql
--
--   · Añade _nom_anio: por persona, lo cobrado cada mes de este año antes del que se calcula, los meses en que tenía contrato y no hay nómina, y lo del año anterior.
--     Un mes sale de Cegid (lab_import_fila, por el NIF y con las reglas de lab_ficha_nominas) o de Sumied: de Sumied, si ese mes ya es oficial o si Cegid no lo tiene.
--   · Reemplaza cuatro funciones sin cambiar su firma, y de cada una solo lo que se nombra: _nom_personas trae además eso y el modelo 145; nom_confirmar entiende
--     «calcular», para quitar una retención puesta a mano; nom_confirmar_ver no enseña lo nuevo; _nom_motor, la versión.
--   · La retención puesta a mano sigue mandando aunque después cambie la de Cegid o la pedida: se dice (ha_cambiado). Antes se dejaba de usar y había que confirmar otra vez.
--   · lab_retencion_confirmada.pct admite nulo: desde ese mes, la calculada.
--   · No toca ninguna fila. Sigue siendo de prueba: nada sale hacia la contabilidad, el portal, los modelos ni las cuotas. Folvy, igual: solo cuentas con marca.
-- Vuelta atrás: supabase/vuelta-atras/20261228T1100_gst6gx_nom3b_retencion_en_la_nomina.down.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('public.lab_retencion_confirmada') is null or not exists (select 1 from public.lab_regla r where r.clave = 'irpf_escala_tipo') then
    raise exception 'NOM3b necesita antes NOM2d y NOM3a.';
  end if;
end $$;
select public._respaldar_funcion('public._nom_personas(uuid,uuid,integer,integer,uuid[])', '20261228T1100');
select public._respaldar_funcion('public._nom_motor()', '20261228T1100');
select public._respaldar_funcion('public.nom_confirmar(uuid,integer,integer,jsonb)', '20261228T1100');
select public._respaldar_funcion('public.nom_confirmar_ver(uuid,integer,integer)', '20261228T1100');

alter table public.lab_retencion_confirmada alter column pct drop not null;
comment on column public.lab_retencion_confirmada.pct is 'La que puso una persona a mano. Nulo (NOM3b): desde ese mes vuelve a valer la que calcula Sumied.';

-- Lo de Cegid que no trae la base de IRPF, o la trae a cero habiendo cobrado, no vale: ese mes falta.
create or replace function public._nom_anio(p_account uuid, p_company uuid, p_anio int, p_mes int, p_personas uuid[] default null)
returns table (persona uuid, anio jsonb)
-- El planificador cree que cada paso trae una fila y las cruza una a una: con 500 personas, medio minuto. Sin eso, dos segundos.
language sql stable set search_path = public set enable_nestloop = off as $$
  with gente as materialized (
    select e.id, public._lab_nif(e.dni) as nif, coalesce(public._lab_nif(e.dni), e.id::text) as quien, p.lote_id as lote from public.employees e left join public.lab_persona p on p.employee_id = e.id
     where e.account_id = p_account and e.company_id = p_company and (p_personas is null or e.id = any (p_personas))
  ), hojas as materialized (
    select l.id as lote, l.company_id, l.subido_at, f.fila_n, f.datos as d, public._lab_nif(f.datos ->> 'nif') as nif, public._lab_num(f.datos ->> 'anio')::int as anio, public._lab_num(f.datos ->> 'mes')::int as mes
      from public.lab_import_lote l join public.lab_import_fila f on f.lote_id = l.id and f.account_id = l.account_id
     where l.account_id = p_account and l.estado not in ('deshecho', 'descartado') and l.resumen ? 'volcado' and f.hoja = 'nominas' and f.estado in ('ok', 'aviso')
       and public._lab_num(f.datos ->> 'anio') in (p_anio - 1, p_anio) and public._lab_num(f.datos ->> 'mes') between 1 and 12
  ), suyas as (
    select g.id as persona, h.*, coalesce(public._lab_cod(h.d ->> 'trabajador'), '') as codigo, coalesce(public._lab_num(h.d ->> 'recibo'), 1) as recibo,
           -- Un mes en dos paquetes: vale el último subido, con todos sus recibos.
           first_value(h.lote) over (partition by g.id, h.anio, h.mes order by h.subido_at desc, h.lote) as manda
      from gente g join hojas h on h.nif = g.nif and (h.company_id = p_company or h.lote = g.lote)
  ), recibos as (
    select distinct on (s.persona, s.anio, s.mes, s.codigo, s.recibo) s.persona, s.anio, s.mes, public._lab_num(s.d ->> 'Devengado') as devengado, public._lab_num(s.d ->> 'Exento') as exento, public._lab_num(s.d ->> 'Base I.R.P.F.') as base,
           public._lab_num(s.d ->> 'S.S.Trab.') as ss, public._lab_num(s.d ->> 'Retención') as retenido
      from suyas s where s.lote = s.manda order by s.persona, s.anio, s.mes, s.codigo, s.recibo, s.fila_n desc
  ), leidos as (
    -- Un recibo sin nada que tribute está bien si no cobró o si todo es exento (una indemnización).
    select r.persona, r.anio, r.mes, sum(r.base) as base, sum(coalesce(r.ss, 0)) as ss, sum(coalesce(r.retenido, 0)) as retenido,
           bool_and(coalesce(r.base, 0) <> 0 or coalesce(r.devengado, 0) = 0 or coalesce(r.exento, 0) >= r.devengado) as vale
      from recibos r group by r.persona, r.anio, r.mes
  ), cegid as (
    select l.persona, l.anio, l.mes, coalesce(l.base, 0) as base, l.ss, l.retenido from leidos l where l.vale
  ), sumied as (
    -- Por el DNI, como lo de Cegid: quien vuelve con otra ficha es la misma persona.
    select g.id as persona, m.anio::int as anio, m.mes::int as mes, sum(r.base_irpf) as base, sum(r.ss_trabajador) as ss, sum(r.irpf) as retenido,
           exists (select 1 from public.nom_empresa e where e.company_id = p_company and e.oficial_desde <= make_date(m.anio, m.mes, 1)) as oficial
      from public.nom_mes m join public.nom_recibo r on r.mes_id = m.id join public.employees e on e.id = r.employee_id
      join gente g on g.quien = coalesce(public._lab_nif(e.dni), e.id::text)
     where m.company_id = p_company and m.anio in (p_anio - 1, p_anio) group by g.id, m.anio, m.mes having bool_and(r.calculado)
  ), meses as materialized (
    select x.persona, x.anio, x.mes, x.de, x.base, x.ss, x.retenido from (
      select s.persona, s.anio, s.mes, 'sumied' as de, s.base, s.ss, s.retenido from sumied s where s.oficial or not exists (select 1 from cegid c where (c.persona, c.anio, c.mes) = (s.persona, s.anio, s.mes))
      union all
      select c.persona, c.anio, c.mes, 'cegid', c.base, c.ss, c.retenido from cegid c where not exists (select 1 from sumied s where s.oficial and (s.persona, s.anio, s.mes) = (c.persona, c.anio, c.mes))) x
  ), dias as materialized (
    -- Los días de este año, antes de este mes, en que tenía algún contrato, por mes.
    select g.id as persona, extract(month from d.dia)::int as mes, count(*) as n from gente g cross join generate_series(make_date(p_anio, 1, 1), make_date(p_anio, p_mes, 1) - 1, interval '1 day') d(dia)
     where exists (select 1 from public.lab_contrato k where k.account_id = p_account and k.employee_id = g.id and k.fecha_alta <= d.dia and (k.fecha_baja is null or k.fecha_baja >= d.dia))
     group by 1, 2
  ), cobrado as (
    select m.persona, jsonb_agg(jsonb_build_object('mes', m.mes, 'de', m.de, 'base', m.base::text, 'ss', m.ss::text, 'retenido', m.retenido::text) order by m.mes) filter (where m.anio = p_anio and m.mes < p_mes) as meses,
           count(*) filter (where m.anio = p_anio - 1) as antes_n, sum(m.base) filter (where m.anio = p_anio - 1) as antes_base
      from meses m group by m.persona
  ), sin_leer as (
    -- Falta un mes si tenía contrato y no hay nómina, o si la hay y no se entiende, aunque ya no tuviera contrato (un finiquito cobrado después).
    select x.persona, x.mes, sum(x.n) as n from (select d.persona, d.mes, d.n from dias d union all select l.persona, l.mes, 0 from leidos l where l.anio = p_anio and l.mes < p_mes and not l.vale) x group by 1, 2
  ), contratado as (
    select d.persona, sum(d.n) as n, jsonb_agg(d.mes order by d.mes) filter (where m.persona is null) as faltan
      from sin_leer d left join meses m on m.persona = d.persona and m.anio = p_anio and m.mes = d.mes group by d.persona
  )
  select g.id, jsonb_build_object('meses', coalesce(c.meses, '[]'), 'faltan', coalesce(k.faltan, '[]'), 'dias_antes', coalesce(k.n, 0),
      'anterior', case when c.antes_n > 0 then jsonb_build_object('meses', c.antes_n, 'base', c.antes_base::text) end)
    from gente g left join cobrado c on c.persona = g.id left join contratado k on k.persona = g.id
$$;
comment on function public._nom_anio(uuid, uuid, int, int, uuid[]) is 'NOM3b (28/12/2026). Lo cobrado, cotizado y retenido a cada persona en el año antes de un mes, los meses que faltan y el total del año anterior. Solo para el servidor.';
revoke all on function public._nom_anio(uuid, uuid, int, int, uuid[]) from public, anon, authenticated;
grant execute on function public._nom_anio(uuid, uuid, int, int, uuid[]) to service_role;

-- Se cambia solo lo que se nombra, sobre lo que hay puesto; si no está como se midió el 28/12, no se toca nada.
do $parches$
declare p record; v_def text; v_n int; v_antes text := '';
begin
  for p in select * from (values
      (1, 'public._nom_personas(uuid,uuid,integer,integer,uuid[])', $t$  ), partes as ($t$, $t$  ), anios as materialized (
    -- NOM3b: lo ya cobrado este año, para la retención.
    select z.persona, z.anio from public._nom_anio(p_account, p_company, p_anio, p_mes, p_personas) z
  ), partes as ($t$),
      (2, 'public._nom_personas(uuid,uuid,integer,integer,uuid[])', $t$      -- Hasta que se calcule la retención (NOM3): la última de Cegid o la que ha pedido la persona, la mayor. El mínimo y el máximo son los que pone su contrato.$t$,
       $t$      -- La retención la calcula el servidor (retencion.ts, NOM3b). El mínimo y el máximo son los que pone su contrato.$t$),
      (3, 'public._nom_personas(uuid,uuid,integer,integer,uuid[])', $t$                      -- NOM2d: lo último que ha confirmado una persona para este contrato este año, y solo si lo que miró (Cegid y lo pedido) sigue igual.
                      'confirmada', (select case when r.cegid_visto is not distinct from p.irpf_cegid_pct and r.pedida_visto is not distinct from m.tipo_voluntario_pct then r.pct::text end
                                       from public.lab_retencion_confirmada r, fechas f
                                      where r.contrato_id = s.contrato and r.company_id = p_company and r.desde <= f.ult and r.desde >= make_date(p_anio, 1, 1)
                                      order by r.desde desc limit 1))$t$,
       $t$                      -- Lo último que ha puesto a mano una persona para este contrato este año. ha_cambiado: lo que miró entonces (Cegid y lo pedido) ya es otro.
                      'confirmada', c.pct::text, 'ha_cambiado', c.pct is not null and (c.cegid_visto is distinct from p.irpf_cegid_pct or c.pedida_visto is distinct from m.tipo_voluntario_pct),
                      'modelo_145', case when m.id is not null then jsonb_build_object('situacion', m.situacion_familiar, 'discapacidad', m.discapacidad, 'hijos', m.hijos, 'ascendientes', m.ascendientes,
                        'pension', m.pension_compensatoria::text, 'alimentos', m.anualidades_alimentos::text, 'vivienda', m.prestamo_vivienda, 'donde', m.ceuta_melilla_palma,
                        'irregulares', m.rentas_irregulares::text, 'otros_gastos', m.otros_gastos::text,
                        -- Desde cuándo lo dice sin dejar de decirlo: cambiar otra cosa del modelo abre uno nuevo y copia lo demás.
                        'mudanza_desde', case when m.movilidad_geografica then (select min(y.efecto_desde) from public.lab_modelo_145 y where y.employee_id = s.persona and y.movilidad_geografica and y.efecto_desde <= m.efecto_desde
                          and not exists (select 1 from public.lab_modelo_145 z where z.employee_id = s.persona and z.movilidad_geografica is not true and z.efecto_desde <= m.efecto_desde
                                           and (z.efecto_desde, z.created_at) > (y.efecto_desde, y.created_at) and (z.efecto_desde, z.created_at) < (m.efecto_desde, m.created_at))) end,
                        'prevision', case when coalesce(m.ejercicio, extract(year from m.efecto_desde)) = p_anio then m.prevision_retribucion::text end) end,
                      'anio', (select z.anio from anios z where z.persona = s.persona))$t$),
      (4, 'public._nom_personas(uuid,uuid,integer,integer,uuid[])', $t$left join lateral (select x.tipo_voluntario_pct from public.lab_modelo_145 x, fechas f where x.employee_id = s.persona and x.efecto_desde <= f.ult order by x.efecto_desde desc, x.created_at desc limit 1) m on true),$t$,
       $t$left join lateral (select x.* from public.lab_modelo_145 x, fechas f where x.employee_id = s.persona and x.efecto_desde <= f.ult order by x.efecto_desde desc, x.created_at desc limit 1) m on true
                      left join lateral (select r.* from public.lab_retencion_confirmada r, fechas f where r.contrato_id = s.contrato and r.company_id = p_company and r.desde <= f.ult and r.desde >= make_date(p_anio, 1, 1)
                                          order by r.desde desc limit 1) c on true),$t$),
      (5, 'public._nom_personas(uuid,uuid,integer,integer,uuid[])', $t$'vigente_desde', x.vigente_desde, 'vigente_hasta', x.vigente_hasta, 'lote_id', x.lote_id)$t$,
       $t$'vigente_desde', x.vigente_desde, 'vigente_hasta', x.vigente_hasta, 'lote_id', x.lote_id,
                    -- NOM3b: si acaba porque cambia el importe, o porque deja de cobrarlo.
                    'sigue', x.vigente_hasta is not null and exists (select 1 from public.lab_persona_concepto y where y.contrato_id = x.contrato_id and lower(y.concepto_codigo) = lower(x.concepto_codigo)
                                                                       and y.vigente_desde = x.vigente_hasta + 1))$t$),
      (6, 'public.nom_confirmar_ver(uuid,integer,integer)', $t$'retencion', p.entrada -> 'retencion',$t$, $t$'retencion', (p.entrada -> 'retencion') - 'modelo_145' - 'anio',$t$),
      (7, 'public.nom_confirmar(uuid,integer,integer,jsonb)', $t$        v_pct := public._lab_num_finito(q ->> 'retencion');
        if v_pct is null or v_pct < 0 or v_pct > 100 or v_pct <> round(v_pct, 2) then$t$,
       $t$        -- NOM3b: «calcular» quita la que se puso a mano, desde este mes.
        v_pct := case when q ->> 'retencion' <> 'calcular' then public._lab_num_finito(q ->> 'retencion') end;
        if q ->> 'retencion' <> 'calcular' and (v_pct is null or v_pct < 0 or v_pct > 100 or v_pct <> round(v_pct, 2)) then$t$),
      (8, 'public.nom_confirmar(uuid,integer,integer,jsonb)', $t$'Retención confirmada antes de calcular la nómina'$t$, $t$case when v_pct is null then 'La retención vuelve a ser la calculada' else 'Retención puesta a mano' end$t$)
    ) as t(orden, firma, viejo, nuevo) order by orden
  loop
    -- Los cambios de una función entran juntos: por separado no se entiende.
    if p.firma <> v_antes then
      if v_antes <> '' then execute v_def; end if;
      v_def := pg_get_functiondef(p.firma::regprocedure); v_antes := p.firma;
    end if;
    -- Pasada dos veces, la segunda no hace nada.
    continue when position(p.nuevo in v_def) > 0;
    v_n := (length(v_def) - length(replace(v_def, p.viejo, ''))) / length(p.viejo);
    if v_n <> 1 then raise exception 'NOM3b: % tiene % veces «%» y se esperaba una: no se toca nada.', p.firma, v_n, p.viejo using errcode = 'P0001'; end if;
    v_def := replace(v_def, p.viejo, p.nuevo);
  end loop;
  execute v_def;
end $parches$;
comment on function public.nom_confirmar(uuid, int, int, jsonb) is 'NOM2d (27/12/2026). Una persona confirma (o cambia) el sueldo antes de calcular, y pone a mano la retención si no vale la calculada («calcular» la quita, NOM3b). Pide Laboral, modificar, en esa empresa. No cambia nada en Cegid.';
create or replace function public._nom_motor() returns text language sql immutable set search_path = public as $$ select 'nom3b-1'::text $$;
