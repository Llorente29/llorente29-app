-- supabase/migrations/20261214T0300_e6d_informe_cliente.sql
--
-- E6d · Los datos del «Informe para el cliente» y de la pantalla «Análisis» (propuesta de configuración y analítica,
-- 07/12). SOLO LEE: cuatro funciones nuevas, todas security invoker (con la RLS de quien lee, como conta_saldos_cuentas
-- y conta_resultado_por_local). No cambia ninguna tabla ni ninguna función que ya exista. Sin pantalla todavía.
--
--   1. _conta_informe_apuntes(empresa, desde, hasta): lo validado (y lo anulado con su contraasiento, que se compensan)
--      sumado por cuenta, mes, local, marca, canal y «común», con la CLASE de cada asiento:
--        · regularización: la de fiscal_year_closing; o un asiento de cierre (source_type 'closing') o traído de ERP10
--          ('migrated') el último día de su ejercicio que lleva la 129 y cuentas de los grupos 6 o 7 («Pérdidas y
--          Ganancias» de ERP10, serie 9);
--        · cierre: el de fiscal_year_closing; o uno de esos que no lleva 6 ni 7 y sí la 129 o dice «cierre» («Cierre del
--          ejercicio» de ERP10);
--        · apertura: la de fiscal_year_closing, source_type 'opening' o la «Apertura del ejercicio» traída el primer día;
--        · normal: todo lo demás (también las nóminas, las amortizaciones y el IVA de la serie 9 de ERP10).
--      conta_saldos_cuentas no reconoce la regularización ni el cierre TRAÍDOS de ERP10 (son 'migrated'): por eso esta
--      clasificación va aparte y no se cambia aquélla (queda dicho en el PR).
--   2. _conta_informe_linea(empresa, modelo, estado, cuenta, saldo): la línea del modelo oficial a la que va una cuenta,
--      con el mapeo de la empresa (annual_accounts_mapping: lo propio manda sobre la serie). La misma regla que colocar()
--      de src/modules/conta/lib/cuentasAnuales.ts (E4/C05): el prefijo más largo; si hay dos (activo y pasivo), por el
--      signo del saldo; una fila propia «excluded» la deja sin sitio.
--   3. _conta_informe_estado(modelo, estado, hojas): de los importes de cada línea a todo el estado: cada padre suma a sus
--      hijos; en el balance, los totales son la suma de su lado; en la PyG, cada total con su fórmula («(1 + … + 11)»
--      suma las líneas desde el total anterior; «(A + B)» suma totales).
--   4. conta_informe_cliente(empresa, mes, modelo = 'abreviado'): un JSON con los bloques del informe (ver el comentario
--      de la función). El mes es cualquier día del mes; el año anterior es el mismo mes del año anterior. Lo marcado
--      «común» solo es común si la empresa tiene regla de reparto (allocation_rule) que sume 100 el último día del mes;
--      si no, es «común sin repartir» y cuenta como sin asignar, también en el aviso de gasto sin local (Julio, 08/12).
--
-- Vuelta atrás: supabase/vuelta-atras/20261214T0300_e6d_informe_cliente.down.sql

-- 1 · Los apuntes, sumados, con su clase ------------------------------------------------------------------------------
create or replace function public._conta_informe_apuntes(p_company uuid, p_desde date, p_hasta date)
returns table (company_account_id uuid, code text, name text, tc text, mes date, clase text,
               location_id uuid, brand_id uuid, channel_id uuid, is_common boolean, debe numeric, haber numeric)
language sql stable security invoker set search_path = public as $$
  with e as (
    select e.id, e.entry_date, e.source_type, coalesce(e.concept, '') as concept,
           coalesce(fy.starts_on, make_date(extract(year from e.entry_date)::int, 1, 1))  as ini,
           coalesce(fy.ends_on,   make_date(extract(year from e.entry_date)::int, 12, 31)) as fin
      from public.journal_entry e
      left join public.fiscal_year fy on fy.id = e.fiscal_year_id
     where e.company_id = p_company and e.status in ('validado', 'anulado') and e.entry_date between p_desde and p_hasta
  ), c as (
    select fc.regularization_entry_id as r, fc.closing_entry_id as ci, fc.opening_entry_id as o
      from public.fiscal_year_closing fc where fc.company_id = p_company
  ), fin as (
    -- Los candidatos a regularización o cierre: de cierre, o traídos el último día de su ejercicio.
    select l.entry_id,
           bool_or(coalesce(a.template_code, a.code) like '129%') as t129,
           bool_or(coalesce(a.template_code, a.code) ~ '^[67]')   as t67
      from public.journal_line l
      join e on e.id = l.entry_id
      join public.company_account a on a.id = l.company_account_id
     where e.source_type = 'closing' or (e.source_type = 'migrated' and e.entry_date = e.fin)
     group by l.entry_id
  ), clase as (
    select e.id,
           case
             when e.id in (select o from c where o is not null) or e.source_type = 'opening' then 'apertura'
             when e.id in (select r from c where r is not null) then 'regularizacion'
             when e.id in (select ci from c where ci is not null) then 'cierre'
             when f.entry_id is not null and f.t67 and (f.t129 or e.source_type = 'closing') then 'regularizacion'
             when f.entry_id is not null and not f.t67 and (f.t129 or e.source_type = 'closing' or e.concept ~* 'cierre') then 'cierre'
             when e.source_type = 'migrated' and e.entry_date = e.ini and e.concept ~* '^\s*apertura' then 'apertura'
             else 'normal'
           end as clase
      from e left join fin f on f.entry_id = e.id
  )
  select l.company_account_id, a.code, a.name, coalesce(a.template_code, a.code) as tc,
         date_trunc('month', e.entry_date)::date as mes, k.clase,
         l.location_id, l.brand_id, l.channel_id, coalesce(l.is_common, false) as is_common,
         sum(l.debit) as debe, sum(l.credit) as haber
    from public.journal_line l
    join e on e.id = l.entry_id
    join clase k on k.id = e.id
    join public.company_account a on a.id = l.company_account_id
   group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
$$;
comment on function public._conta_informe_apuntes(uuid, date, date) is
  'E6d. Lo validado (y lo anulado, que su contraasiento compensa) de una empresa entre dos fechas, sumado por cuenta, mes, local, marca, canal y común, con la clase del asiento: apertura, regularización, cierre o normal (también la regularización y el cierre traídos de ERP10). Con la RLS de quien lee.';
revoke all on function public._conta_informe_apuntes(uuid, date, date) from public, anon;
grant execute on function public._conta_informe_apuntes(uuid, date, date) to authenticated;

-- 2 · A qué línea del modelo va una cuenta ----------------------------------------------------------------------------
create or replace function public._conta_informe_linea(p_company uuid, p_model text, p_statement text, p_cuenta text, p_saldo numeric)
returns text
language sql stable security invoker set search_path = public as $$
  with efectivo as (
    select m.line_code, m.account_prefix, m.by_balance, coalesce(m.excluded, false) as excluded
      from public.annual_accounts_mapping m
     where m.model = p_model and m.statement = p_statement and p_cuenta like m.account_prefix || '%'
       and (m.company_id = p_company
            or (m.company_id is null and not exists (
                  select 1 from public.annual_accounts_mapping p
                   where p.company_id = p_company and p.model = p_model and p.statement = p_statement
                     and p.account_prefix = m.account_prefix
                     and (p.by_balance is null or p.by_balance is not distinct from m.by_balance))))
  ), top as (
    select * from efectivo where length(account_prefix) = (select max(length(account_prefix)) from efectivo)
  )
  select case when bool_or(t.excluded) then null
              else (select t2.line_code from top t2
                     order by (t2.by_balance = case when p_saldo >= 0 then 'deudor' else 'acreedor' end) desc nulls last,
                              (t2.by_balance is null) desc, t2.line_code
                     limit 1) end
    from top t
$$;
comment on function public._conta_informe_linea(uuid, text, text, text, numeric) is
  'E6d. La línea del modelo oficial (annual_accounts_line) a la que va una cuenta con un saldo deudor dado, con el mapeo de la empresa. Misma regla que colocar() de cuentasAnuales.ts. null = sin sitio.';
revoke all on function public._conta_informe_linea(uuid, text, text, text, numeric) from public, anon;
grant execute on function public._conta_informe_linea(uuid, text, text, text, numeric) to authenticated;

-- 3 · De las líneas con importe a todo el estado, con padres y totales -------------------------------------------------
create or replace function public._conta_informe_estado(p_model text, p_statement text, p_hojas jsonb)
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v jsonb := '{}'::jsonb;
  r record;
  v_desde numeric := 0;   -- lo de las líneas de arriba desde el total anterior (PyG)
  v_terms text[];
  v_t text;
  v_total numeric;
  v_numericos boolean;
begin
  -- Cada línea con lo suyo.
  for r in select code from public.annual_accounts_line where model = p_model and statement = p_statement and not is_total loop
    v := v || jsonb_build_object(r.code, round(coalesce((p_hojas ->> r.code)::numeric, 0), 2));
  end loop;
  -- Los padres suman a sus hijos: de abajo arriba (los hijos van detrás de su padre).
  for r in select code, parent_code from public.annual_accounts_line
            where model = p_model and statement = p_statement and not is_total and parent_code is not null
            order by sort_order desc loop
    v := jsonb_set(v, array[r.parent_code], to_jsonb(round((v ->> r.parent_code)::numeric + (v ->> r.code)::numeric, 2)));
  end loop;
  -- Los totales.
  for r in select code, text, side, sort_order, parent_code, is_total from public.annual_accounts_line
            where model = p_model and statement = p_statement order by sort_order loop
    if not r.is_total then
      if r.parent_code is null then v_desde := v_desde + (v ->> r.code)::numeric; end if;
      continue;
    end if;
    if p_statement = 'balance' then
      select coalesce(sum((v ->> l.code)::numeric), 0) into v_total
        from public.annual_accounts_line l
       where l.model = p_model and l.statement = p_statement and not l.is_total and l.parent_code is null and l.side = r.side;
    else
      v_terms := regexp_split_to_array(regexp_replace(coalesce(substring(r.text from '\(([^()]*\+[^()]*)\)\s*\.?\s*$'), ''), '\s+', '', 'g'), '\+');
      v_numericos := exists (select 1 from unnest(v_terms) x where x ~ '^\d+$');
      v_total := case when v_numericos then v_desde else 0 end;
      foreach v_t in array v_terms loop
        if v_t <> '' and v_t !~ '^\d+$' then
          v_total := v_total + coalesce((v ->> ('=' || v_t))::numeric, (v ->> v_t)::numeric, 0);
        end if;
      end loop;
      if array_length(v_terms, 1) is null or v_terms = array[''] then v_total := v_desde; end if;
      v_desde := 0;
    end if;
    v := v || jsonb_build_object(r.code, round(v_total, 2));
  end loop;
  return v;
end $$;
comment on function public._conta_informe_estado(text, text, jsonb) is
  'E6d. De los importes de las líneas de un estado (balance, pyg) a todas sus líneas: los padres suman a sus hijos y los totales salen de su lado (balance) o de su fórmula (PyG). Misma regla que calcularEstado() de cuentasAnuales.ts.';
revoke all on function public._conta_informe_estado(text, text, jsonb) from public, anon;
grant execute on function public._conta_informe_estado(text, text, jsonb) to authenticated;

-- 4 · El informe ------------------------------------------------------------------------------------------------------
create or replace function public.conta_informe_cliente(p_company uuid, p_mes date, p_modelo text default 'abreviado')
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_desde_mes  date := date_trunc('month', p_mes)::date;
  v_hasta      date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_desde_aa   date := date_trunc('month', p_mes - interval '1 year')::date;
  v_hasta_aa   date := (date_trunc('month', p_mes - interval '1 year') + interval '1 month - 1 day')::date;
  v_serie_desde date := (date_trunc('month', p_mes) - interval '11 months')::date;
  v_ini        date;
  v_ini_aa     date;
  v_lee_desde  date;
  v_base       jsonb;
  v_hojas      jsonb;
  v_pyg        jsonb := '{}';
  v_bal        jsonb := '{}';
  v_sin_sitio  jsonb;
  v_lineas_pyg jsonb;
  v_lineas_bal jsonb;
  v_grupos     jsonb;
  v_serie      jsonb;
  v_analitica  jsonb;
  v_avisos     jsonb := '[]';
  v_ratios     jsonb := '{}';
  v_corte      text;
  v_d date; v_h date;
  v_nombre     text;
  v_aviso      jsonb;
  -- ratios
  ac numeric; pc numeric; pn numeric; fp numeric; pasivo numeric; activo numeric; clientes numeric; proveedores numeric;
  res_anio numeric; res_expl numeric; ventas numeric; aprov numeric; dias int; v_ini_corte date; v_hasta_corte date; v_k text;
  v_motivo text;
  v_reparto boolean;   -- lo común se reparte: hay regla de reparto que suma 100 el último día del mes
begin
  if p_mes is null then raise exception 'Falta el mes del informe.' using errcode = '22023'; end if;
  if not exists (select 1 from public.annual_accounts_line where model = p_modelo and statement = 'pyg') then
    raise exception 'No existe el modelo «%».', p_modelo using errcode = '22023';
  end if;
  select legal_name into v_nombre from public.company where id = p_company;
  if v_nombre is null then raise exception 'No ves esa empresa.' using errcode = '42501'; end if;

  select starts_on into v_ini from public.fiscal_year where company_id = p_company and v_hasta between starts_on and ends_on limit 1;
  v_ini := coalesce(v_ini, date_trunc('year', v_hasta)::date);
  select starts_on into v_ini_aa from public.fiscal_year where company_id = p_company and v_hasta_aa between starts_on and ends_on limit 1;
  v_ini_aa := coalesce(v_ini_aa, date_trunc('year', v_hasta_aa)::date);
  if extract(day from v_ini) <> 1 or extract(day from v_ini_aa) <> 1 then
    raise exception 'El ejercicio de esta empresa no empieza el día 1 de un mes: el informe mensual no sabe partirlo.' using errcode = '22023';
  end if;
  v_lee_desde := least(v_ini_aa, v_serie_desde, v_desde_aa);
  -- Lo común solo es común si hay con qué repartirlo (la misma regla que conta_resultado_por_local). Sin regla que sume
  -- 100, lo marcado común es un hueco: «común sin repartir», que cuenta como sin asignar (Julio, 08/12).
  select coalesce(sum(r.pct), 0) = 100 into v_reparto from public.allocation_rule r
   where r.company_id = p_company and v_hasta between r.valid_from and coalesce(r.valid_to, v_hasta);

  -- Todo lo que se lee, una vez.
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v_base from public._conta_informe_apuntes(p_company, v_lee_desde, v_hasta) x;

  -- ── PyG: mes, mismo mes del año anterior, año y año anterior a la misma fecha ──
  for v_corte, v_d, v_h in values ('mes', v_desde_mes, v_hasta), ('mes_anio_anterior', v_desde_aa, v_hasta_aa),
                                  ('anio', v_ini, v_hasta), ('anio_anterior', v_ini_aa, v_hasta_aa) loop
    select coalesce(jsonb_object_agg(linea, importe) filter (where linea is not null), '{}') into v_hojas from (
      select linea, sum(-saldo) as importe from (
        select public._conta_informe_linea(p_company, p_modelo, 'pyg', b.tc, sum(b.debe - b.haber)) as linea, sum(b.debe - b.haber) as saldo
          from jsonb_to_recordset(v_base) b(code text, tc text, mes date, clase text, debe numeric, haber numeric)
         where b.tc ~ '^[67]' and b.clase not in ('regularizacion', 'cierre') and b.mes between v_d and v_h
         group by b.code, b.tc) s group by linea) t;
    v_pyg := v_pyg || jsonb_build_object(v_corte, public._conta_informe_estado(p_modelo, 'pyg', v_hojas));
  end loop;

  select jsonb_agg(jsonb_build_object('codigo', l.code, 'texto', l.text, 'nivel', l.level, 'padre', l.parent_code,
           'total', l.is_total, 'a_crear', l.to_create,
           'mes', (v_pyg #>> array['mes', l.code])::numeric,
           'mes_anio_anterior', (v_pyg #>> array['mes_anio_anterior', l.code])::numeric,
           'anio', (v_pyg #>> array['anio', l.code])::numeric,
           'anio_anterior', (v_pyg #>> array['anio_anterior', l.code])::numeric) order by l.sort_order)
    into v_lineas_pyg
    from public.annual_accounts_line l where l.model = p_modelo and l.statement = 'pyg';

  -- Por grupos (dos cifras) y subgrupos (tres), en positivo lo que suma al resultado.
  with g as (
    select b.tc, b.mes, b.debe, b.haber from jsonb_to_recordset(v_base) b(tc text, mes date, clase text, debe numeric, haber numeric)
     where b.tc ~ '^[67]' and b.clase not in ('regularizacion', 'cierre')
  ), niv as (
    select n, left(g.tc, n) as codigo,
           round(sum(g.haber - g.debe) filter (where g.mes between v_desde_mes and v_hasta), 2) as mes,
           round(sum(g.haber - g.debe) filter (where g.mes between v_desde_aa and v_hasta_aa), 2) as mes_anio_anterior,
           round(sum(g.haber - g.debe) filter (where g.mes between v_ini and v_hasta), 2) as anio,
           round(sum(g.haber - g.debe) filter (where g.mes between v_ini_aa and v_hasta_aa), 2) as anio_anterior
      from g cross join (values (2), (3)) k(n) group by n, left(g.tc, n)
  )
  select jsonb_build_object(
           'grupos', coalesce(jsonb_agg(jsonb_build_object('codigo', niv.codigo, 'nombre', p.name, 'mes', coalesce(niv.mes, 0),
                       'mes_anio_anterior', coalesce(niv.mes_anio_anterior, 0), 'anio', coalesce(niv.anio, 0), 'anio_anterior', coalesce(niv.anio_anterior, 0))
                       order by niv.codigo) filter (where niv.n = 2), '[]'),
           'subgrupos', coalesce(jsonb_agg(jsonb_build_object('codigo', niv.codigo, 'nombre', p.name, 'mes', coalesce(niv.mes, 0),
                       'mes_anio_anterior', coalesce(niv.mes_anio_anterior, 0), 'anio', coalesce(niv.anio, 0), 'anio_anterior', coalesce(niv.anio_anterior, 0))
                       order by niv.codigo) filter (where niv.n = 3), '[]'))
    into v_grupos
    from niv
    left join lateral (select pa.name from public.pgc_account pa where pa.code = niv.codigo and pa.valid_to is null
                        order by (pa.plan = 'pymes') desc limit 1) p on true
   where coalesce(niv.mes, 0) <> 0 or coalesce(niv.mes_anio_anterior, 0) <> 0 or coalesce(niv.anio, 0) <> 0 or coalesce(niv.anio_anterior, 0) <> 0;

  -- ── Balance a fin de mes y a la misma fecha del año anterior (fondos propios con el resultado del año) ──
  for v_corte, v_d, v_h in values ('actual', v_ini, v_hasta), ('anterior', v_ini_aa, v_hasta_aa) loop
    select coalesce(jsonb_object_agg(linea, importe) filter (where linea is not null), '{}'),
           coalesce(jsonb_agg(jsonb_build_object('cuenta', code, 'plantilla', tc, 'saldo', saldo)) filter (where linea is null and saldo <> 0), '[]')
      into v_hojas, v_sin_sitio
      from (
        select s.code, s.tc, s.linea, s.saldo,
               round(sum(case when al.side = 'activo' then s.saldo else -s.saldo end) over (partition by s.linea), 2) as importe
          from (select b.code, b.tc, round(sum(b.debe - b.haber), 2) as saldo,
                       public._conta_informe_linea(p_company, p_modelo, 'balance', b.tc, sum(b.debe - b.haber)) as linea
                  from jsonb_to_recordset(v_base) b(code text, tc text, mes date, clase text, debe numeric, haber numeric)
                 where b.tc ~ '^[1-7]' and b.clase <> 'cierre' and b.mes between v_d and v_h
                 group by b.code, b.tc) s
          left join public.annual_accounts_line al on al.model = p_modelo and al.statement = 'balance' and al.code = s.linea) t;
    v_bal := v_bal || jsonb_build_object(v_corte, public._conta_informe_estado(p_modelo, 'balance', v_hojas),
                                         'sin_sitio_' || v_corte, v_sin_sitio);
  end loop;

  select jsonb_agg(jsonb_build_object('codigo', l.code, 'texto', l.text, 'nivel', l.level, 'padre', l.parent_code, 'lado', l.side,
           'total', l.is_total, 'a_crear', l.to_create,
           'actual', (v_bal #>> array['actual', l.code])::numeric,
           'anterior', (v_bal #>> array['anterior', l.code])::numeric) order by l.sort_order)
    into v_lineas_bal
    from public.annual_accounts_line l where l.model = p_modelo and l.statement = 'balance';

  -- ── Ratios ──
  for v_corte, v_k, v_ini_corte, v_hasta_corte in values ('actual', 'anio', v_ini, v_hasta), ('anterior', 'anio_anterior', v_ini_aa, v_hasta_aa) loop
    select coalesce(sum((v_bal #>> array[v_corte, l.code])::numeric) filter (where l.side = 'activo' and l.level = 1 and not l.is_total and l.code ~ '\.B$'), 0),
           coalesce(sum((v_bal #>> array[v_corte, l.code])::numeric) filter (where l.side = 'pn_pasivo' and l.level = 1 and not l.is_total and l.code ~ '\.C$'), 0),
           coalesce(sum((v_bal #>> array[v_corte, l.code])::numeric) filter (where l.side = 'pn_pasivo' and l.level = 1 and not l.is_total and l.code ~ '\.A$'), 0),
           coalesce(sum((v_bal #>> array[v_corte, l.code])::numeric) filter (where l.side = 'pn_pasivo' and l.level = 1 and not l.is_total and l.code ~ '\.(B|C)$'), 0),
           coalesce(sum((v_bal #>> array[v_corte, l.code])::numeric) filter (where l.side = 'activo' and l.level = 1 and not l.is_total), 0),
           coalesce(sum((v_bal #>> array[v_corte, l.code])::numeric) filter (where l.side = 'pn_pasivo' and l.level = 2 and l.code ~ '\.A\.A1$'), 0),
           coalesce(sum((v_bal #>> array[v_corte, l.code])::numeric) filter (where l.side = 'activo' and l.code ~ '\.B\.III\.1$'), 0),
           coalesce(sum((v_bal #>> array[v_corte, l.code])::numeric) filter (where l.side = 'pn_pasivo' and l.code ~ '\.C\.V\.1$'), 0)
      into ac, pc, pn, pasivo, activo, fp, clientes, proveedores
      from public.annual_accounts_line l where l.model = p_modelo and l.statement = 'balance';
    select (v_pyg #>> array[v_k, l.code])::numeric into res_anio
      from public.annual_accounts_line l where l.model = p_modelo and l.statement = 'pyg' and l.is_total order by l.sort_order desc limit 1;
    select (v_pyg #>> array[v_k, l.code])::numeric into res_expl
      from public.annual_accounts_line l where l.model = p_modelo and l.statement = 'pyg' and l.is_total order by l.sort_order limit 1;
    ventas := coalesce((v_pyg #>> array[v_k, '1'])::numeric, 0);
    aprov  := -coalesce((v_pyg #>> array[v_k, '4'])::numeric, 0);
    dias   := (v_hasta_corte - v_ini_corte) + 1;
    v_ratios := v_ratios || jsonb_build_object(v_corte, jsonb_build_object(
      'activo_corriente', ac, 'pasivo_corriente', pc, 'patrimonio_neto', pn, 'fondos_propios', fp, 'pasivo', pasivo, 'activo', activo,
      'clientes', clientes, 'proveedores', proveedores, 'resultado', coalesce(res_anio, 0), 'resultado_explotacion', coalesce(res_expl, 0),
      'cifra_negocios', ventas, 'aprovisionamientos', aprov, 'dias', dias,
      'liquidez', jsonb_build_object('valor', case when pc > 0 then round(ac / pc, 2) end,
                                     'motivo', case when pc <= 0 then 'No hay deudas a corto plazo.' end),
      'fondo_maniobra', jsonb_build_object('valor', round(ac - pc, 2), 'motivo', null),
      'endeudamiento', jsonb_build_object('valor', case when activo > 0 then round(pasivo / activo, 4) end,
                                          'motivo', case when activo <= 0 then 'El activo es cero o negativo.' end),
      'autonomia', jsonb_build_object('valor', case when pn > 0 and pasivo > 0 then round(pn / pasivo, 4) end,
                                      'motivo', case when pn <= 0 then 'El patrimonio neto es negativo o cero: no tiene sentido.'
                                                     when pasivo <= 0 then 'No hay deudas.' end),
      'roe', jsonb_build_object('valor', case when pn > 0 then round(coalesce(res_anio, 0) / pn, 4) end,
                                'motivo', case when pn <= 0 then 'El patrimonio neto es negativo o cero: no tiene sentido.' end),
      'roa', jsonb_build_object('valor', case when activo > 0 then round(coalesce(res_expl, 0) / activo, 4) end,
                                'motivo', case when activo <= 0 then 'El activo es cero o negativo.' end),
      'dias_cobro', jsonb_build_object('valor', case when ventas > 0 and clientes >= 0 then round(clientes / ventas * dias) end,
                                       'motivo', case when ventas <= 0 then 'No hay cifra de negocios en el periodo.'
                                                      when clientes < 0 then 'Los clientes tienen saldo acreedor (cobrado de más).' end),
      'dias_pago', jsonb_build_object('valor', case when aprov > 0 and proveedores >= 0 then round(proveedores / aprov * dias) end,
                                      'motivo', case when aprov <= 0 then 'No hay compras (aprovisionamientos) en el periodo.'
                                                     when proveedores < 0 then 'Los proveedores tienen saldo deudor (pagado de más).' end)));
  end loop;

  -- ── Resultado mes a mes, 12 meses (sin regularización ni cierre) ──
  select jsonb_agg(to_jsonb(s) order by s.mes) into v_serie from (
    select to_char(m.mes, 'YYYY-MM') as mes,
           round(coalesce(sum(b.haber - b.debe) filter (where b.tc like '7%'), 0), 2) as ingresos,
           round(coalesce(sum(b.debe - b.haber) filter (where b.tc like '6%'), 0), 2) as gastos,
           round(coalesce(sum(b.haber - b.debe), 0), 2) as resultado,
           round(coalesce(sum(b.debe - b.haber) filter (where b.tc like '60%'), 0), 2) as compras,
           round(coalesce(sum(b.debe - b.haber) filter (where b.tc like '64%'), 0), 2) as personal,
           round(coalesce(sum(b.debe - b.haber) filter (where b.tc like '640%'), 0), 2) as sueldos,
           round(coalesce(sum(b.debe - b.haber) filter (where b.tc like '68%'), 0), 2) as amortizaciones
      from generate_series(v_serie_desde, v_desde_mes, interval '1 month') m(mes)
      left join jsonb_to_recordset(v_base) b(tc text, mes date, clase text, debe numeric, haber numeric)
        on b.mes = m.mes and b.tc ~ '^[67]' and b.clase not in ('regularizacion', 'cierre')
     group by m.mes) s;

  -- ── Analítica del mes: por local, por marca y por canal, con lo común y lo sin asignar aparte ──
  with b as (
    select * from jsonb_to_recordset(v_base) b(tc text, mes date, clase text, location_id uuid, brand_id uuid, channel_id uuid,
                                               is_common boolean, debe numeric, haber numeric)
     where b.tc ~ '^[67]' and b.clase not in ('regularizacion', 'cierre') and b.mes = v_desde_mes
  ), dim as (
    select 'local' as eje, b.location_id as id,
           case when b.location_id is not null then 'asignado' when b.is_common and v_reparto then 'comun'
                when b.is_common then 'comun_sin_repartir' else 'sin_asignar' end as tipo, b.tc, b.debe, b.haber from b
    union all
    select 'marca', b.brand_id, case when b.brand_id is not null then 'asignado' else 'sin_asignar' end, b.tc, b.debe, b.haber from b
    union all
    select 'canal', b.channel_id, case when b.channel_id is not null then 'asignado' else 'sin_asignar' end, b.tc, b.debe, b.haber from b
  ), agg as (
    select d.eje, d.id, d.tipo,
           round(coalesce(sum(d.haber - d.debe) filter (where d.tc like '7%'), 0), 2) as ingresos,
           round(coalesce(sum(d.debe - d.haber) filter (where d.tc like '6%'), 0), 2) as gastos,
           round(coalesce(sum(d.debe - d.haber) filter (where d.tc like '64%'), 0), 2) as personal
      from dim d group by d.eje, d.id, d.tipo
  )
  select jsonb_build_object(
    'por_local', coalesce(jsonb_agg(x.fila order by x.orden, x.nombre) filter (where x.eje = 'local'), '[]'),
    'por_marca', coalesce(jsonb_agg(x.fila order by x.orden, x.nombre) filter (where x.eje = 'marca'), '[]'),
    'por_canal', coalesce(jsonb_agg(x.fila order by x.orden, x.nombre) filter (where x.eje = 'canal'), '[]'))
    into v_analitica
    from (
      select a.eje, case a.tipo when 'asignado' then 0 when 'comun' then 1 when 'comun_sin_repartir' then 2 else 3 end as orden,
             coalesce(lo.name, br.name, ch.name, '') as nombre,
             jsonb_build_object('id', a.id, 'tipo', a.tipo,
               'nombre', case a.tipo when 'comun' then 'Común' when 'comun_sin_repartir' then 'Común sin repartir' when 'sin_asignar' then 'Sin asignar'
                                     else coalesce(lo.name, br.name, ch.name) end,
               'ingresos', a.ingresos, 'gastos', a.gastos, 'personal', a.personal, 'resultado', round(a.ingresos - a.gastos, 2)) as fila
        from agg a
        left join public.locations lo on a.eje = 'local' and lo.id = a.id
        left join public.brand br on a.eje = 'marca' and br.id = a.id
        left join public.sales_channel ch on a.eje = 'canal' and ch.id = a.id
       where a.ingresos <> 0 or a.gastos <> 0) x;

  -- ── Avisos de calidad del dato ──
  -- 1. Gasto e ingresos del mes sin local (lo común sin regla de reparto cuenta como sin local; Julio, 08/12), lo común
  --    aparte (dentro o no de lo sin local, según comun_se_reparte), e ingresos sin marca. Nivel «aviso» desde el 10 %.
  with b as (
    select * from jsonb_to_recordset(v_base) b(tc text, mes date, clase text, location_id uuid, brand_id uuid, is_common boolean, debe numeric, haber numeric)
     where b.tc ~ '^[67]' and b.clase not in ('regularizacion', 'cierre') and b.mes = v_desde_mes
  ), s as (
    select coalesce(sum(debe - haber) filter (where tc like '6%'), 0) as gasto,
           coalesce(sum(debe - haber) filter (where tc like '6%' and location_id is null and (not is_common or not v_reparto)), 0) as gasto_sin,
           coalesce(sum(haber - debe) filter (where tc like '7%'), 0) as ingreso,
           coalesce(sum(haber - debe) filter (where tc like '7%' and location_id is null and (not is_common or not v_reparto)), 0) as ingreso_sin,
           coalesce(sum(haber - debe) filter (where tc like '7%' and brand_id is null), 0) as ingreso_sin_marca,
           coalesce(sum(debe - haber) filter (where tc like '6%' and location_id is null and is_common), 0) as gasto_comun,
           coalesce(sum(haber - debe) filter (where tc like '7%' and location_id is null and is_common), 0) as ingreso_comun
      from b
  )
  select jsonb_build_object('tipo', 'sin_local', 'nivel', case when gasto > 0 and gasto_sin / gasto >= 0.10 then 'aviso' else 'info' end,
           'gasto', round(gasto, 2), 'gasto_sin_local', round(gasto_sin, 2),
           'pct_gasto_sin_local', case when gasto > 0 then round(gasto_sin / gasto * 100, 1) end,
           'ingreso', round(ingreso, 2), 'ingreso_sin_local', round(ingreso_sin, 2),
           'pct_ingreso_sin_local', case when ingreso > 0 then round(ingreso_sin / ingreso * 100, 1) end,
           'ingreso_sin_marca', round(ingreso_sin_marca, 2),
           'pct_ingreso_sin_marca', case when ingreso > 0 then round(ingreso_sin_marca / ingreso * 100, 1) end,
           'gasto_comun', round(gasto_comun, 2), 'pct_gasto_comun', case when gasto > 0 then round(gasto_comun / gasto * 100, 1) end,
           'ingreso_comun', round(ingreso_comun, 2), 'pct_ingreso_comun', case when ingreso > 0 then round(ingreso_comun / ingreso * 100, 1) end,
           'comun_se_reparte', v_reparto)
    into v_aviso from s where gasto_sin <> 0 or ingreso_sin <> 0 or ingreso_sin_marca <> 0 or gasto_comun <> 0 or ingreso_comun <> 0;
  if v_aviso is not null then v_avisos := v_avisos || jsonb_build_array(v_aviso); end if;

  -- 2. Meses con compras (60) por debajo de la mitad de la mediana de los 12 meses.
  v_aviso := null;
  with m as (select (e ->> 'mes') as mes, (e ->> 'compras')::numeric as compras from jsonb_array_elements(v_serie) e),
       med as (select percentile_cont(0.5) within group (order by compras) as mediana from m)
  select jsonb_build_object('tipo', 'compras_bajas', 'nivel', 'aviso', 'mediana', round(med.mediana::numeric, 2),
           'meses', jsonb_agg(jsonb_build_object('mes', m.mes, 'compras', m.compras) order by m.mes))
    into v_aviso from m, med
   where med.mediana > 0 and m.compras < med.mediana * 0.5
   group by med.mediana;
  if v_aviso is not null then v_avisos := v_avisos || jsonb_build_array(v_aviso); end if;

  -- 3. Meses del año (hasta el del informe) sin nóminas (640), si en los 12 meses hubo alguna.
  v_aviso := null;
  with m as (select (e ->> 'mes') as mes, (e ->> 'sueldos')::numeric as sueldos from jsonb_array_elements(v_serie) e)
  select jsonb_build_object('tipo', 'nominas_faltan', 'nivel', 'aviso',
           'meses', jsonb_agg(m.mes order by m.mes))
    into v_aviso from m
   where m.sueldos = 0 and m.mes >= to_char(v_ini, 'YYYY-MM') and exists (select 1 from m m2 where m2.sueldos <> 0)
  having count(*) > 0;
  if v_aviso is not null then v_avisos := v_avisos || jsonb_build_array(v_aviso); end if;

  -- 4. Sin amortizaciones (68) en el año, con inmovilizado en el balance.
  v_aviso := null;
  select jsonb_build_object('tipo', 'sin_amortizaciones', 'nivel', 'aviso',
           'inmovilizado', round(sum((v_bal #>> array['actual', l.code])::numeric), 2))
    into v_aviso
    from public.annual_accounts_line l
   where l.model = p_modelo and l.statement = 'balance' and l.code ~ '^ACT\.A\.(I|II|III)$'
     and not exists (select 1 from jsonb_to_recordset(v_base) b(tc text, mes date, clase text, debe numeric, haber numeric)
                      where b.tc like '68%' and b.clase not in ('regularizacion', 'cierre') and b.mes between v_ini and v_hasta and b.debe - b.haber <> 0)
  having sum((v_bal #>> array['actual', l.code])::numeric) > 0;
  if v_aviso is not null then v_avisos := v_avisos || jsonb_build_array(v_aviso); end if;

  -- 5. Locales con ingresos en el mes y sin gasto de personal (64).
  v_aviso := null;
  select jsonb_build_object('tipo', 'local_sin_personal', 'nivel', 'info',
           'locales', jsonb_agg(jsonb_build_object('id', f ->> 'id', 'nombre', f ->> 'nombre', 'ingresos', (f ->> 'ingresos')::numeric)))
    into v_aviso
    from jsonb_array_elements(v_analitica -> 'por_local') f
   where f ->> 'tipo' = 'asignado' and (f ->> 'ingresos')::numeric > 0 and (f ->> 'personal')::numeric = 0
  having count(*) > 0
     and exists (select 1 from jsonb_array_elements(v_serie) e where (e ->> 'personal')::numeric <> 0);
  if v_aviso is not null then v_avisos := v_avisos || jsonb_build_array(v_aviso); end if;

  -- 6. Cuentas con saldo que no tienen sitio en el modelo (el balance no cuadraría).
  if jsonb_array_length(v_bal -> 'sin_sitio_actual') > 0 then
    v_avisos := v_avisos || jsonb_build_array(jsonb_build_object('tipo', 'cuentas_sin_sitio', 'nivel', 'aviso', 'cuentas', v_bal -> 'sin_sitio_actual'));
  end if;

  return jsonb_build_object(
    'empresa', jsonb_build_object('id', p_company, 'nombre', v_nombre),
    'modelo', p_modelo,
    'mes', to_char(v_desde_mes, 'YYYY-MM'),
    'periodos', jsonb_build_object(
      'mes', jsonb_build_object('desde', v_desde_mes, 'hasta', v_hasta),
      'mes_anio_anterior', jsonb_build_object('desde', v_desde_aa, 'hasta', v_hasta_aa),
      'anio', jsonb_build_object('desde', v_ini, 'hasta', v_hasta),
      'anio_anterior', jsonb_build_object('desde', v_ini_aa, 'hasta', v_hasta_aa)),
    'pyg', jsonb_build_object('lineas', coalesce(v_lineas_pyg, '[]'), 'grupos', v_grupos -> 'grupos', 'subgrupos', v_grupos -> 'subgrupos'),
    'balance', jsonb_build_object('lineas', coalesce(v_lineas_bal, '[]'),
                                  'sin_sitio', jsonb_build_object('actual', v_bal -> 'sin_sitio_actual', 'anterior', v_bal -> 'sin_sitio_anterior')),
    'ratios', v_ratios,
    'serie', coalesce(v_serie, '[]'),
    'analitica', v_analitica,
    'avisos', v_avisos);
end $$;
comment on function public.conta_informe_cliente(uuid, date, text) is
  'E6d. Los datos del «Informe para el cliente» y de «Análisis» de un mes, en un JSON: pyg (modelo oficial —abreviado por defecto— del mes, del mismo mes del año anterior, del año y del año anterior a la misma fecha; y por grupos y subgrupos), balance (a fin de mes y a la misma fecha del año anterior, con el resultado del año en los fondos propios), ratios (null con su motivo cuando no tienen sentido), serie (12 meses, sin regularización ni cierre), analitica (del mes, por local, marca y canal, con lo común —solo si hay regla de reparto; si no, «común sin repartir»— y lo sin asignar aparte) y avisos (huecos del dato). Solo lee; con la RLS de quien lee.';
revoke all on function public.conta_informe_cliente(uuid, date, text) from public, anon;
grant execute on function public.conta_informe_cliente(uuid, date, text) to authenticated;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'conta_lectura') then
    raise notice 'E6d 0300: no existe el rol conta_lectura (normal en staging): no se da ningún permiso.';
    return;
  end if;
  grant execute on function public._conta_informe_apuntes(uuid, date, date), public._conta_informe_linea(uuid, text, text, text, numeric),
                            public._conta_informe_estado(text, text, jsonb), public.conta_informe_cliente(uuid, date, text) to conta_lectura;
end $$;
