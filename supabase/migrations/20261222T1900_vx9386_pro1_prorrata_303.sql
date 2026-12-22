-- supabase/migrations/20261222T1900_vx9386_pro1_prorrata_303.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
-- cambia: public.conta_impuesto_303_cajas · prueba: supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
-- cambia: public.conta_impuesto_303_calcular · prueba: supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
-- cambia: public.conta_impuesto_303_desde_libro · prueba: supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
-- cambia: public._conta_390_lineas · prueba: supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
-- cambia: public.conta_impuesto_390_casillas · prueba: supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
-- cambia: public.conta_impuesto_390_fichero · prueba: supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
-- cambia: public.tax_return_check · prueba: supabase/staging/sql/20261222_pro1_prorrata_303_prueba.sql
--
-- PRO1 · LA PRORRATA DEL I.V.A. DE UN AUTÓNOMO EN ESTIMACIÓN (303 y 390). Medido en ERP10 el 22/12 (sonda pro1): de 364 autónomos
-- leídos por el semáforo, uno (el 1359) lleva la marca ProrrataIva, en 10 recibidas del 4T de 2025 y ninguna de 2026; con la marca, ERP10
-- lleva al gasto la base (7 de 7), así que el 130 no cambia (REGLA 1). El % de ERP10 (su tabla interna por actividad y año) no sale
-- por la API: se pone en Sumied. Hasta hoy, una empresa con prorrata no podía hacer el 303 («Sumied todavía no la declara»).
-- La ley: arts. 102 a 106 de la Ley 37/1992 e instrucciones del 303:
--   · durante el año se deduce el % PROVISIONAL (el definitivo del año anterior); la base va entera a su casilla ([28]…) y solo la
--     cuota deducible a la suya ([29]…). Lo que se autoliquida (UE, inversión del sujeto pasivo) se devenga entero;
--   · en el último periodo, la [44] lleva la regularización: lo del año al % DEFINITIVO menos lo deducido al provisional. El definitivo
--     se redondea a la unidad por exceso (art. 104.Dos) y lo pone una persona; Sumied lo propone con las ventas del año;
--   · general (todas las recibidas) o especial (solo las que lleven «Prorrata I.V.A.», la de Sumied o la marca de ERP10);
--   · el 390: las cuotas al provisional, la [522] con la regularización y el apartado 12 del fichero.
--
-- AÑADE: conta_prorrata_ejercicio (el tipo y los dos % de cada año; vacía), la columna conta_estimacion_erp10_tipo.prorrata (la marca de
-- ERP10; falso) y las funciones _conta_prorrata, conta_prorrata_de, conta_prorrata_poner e conta_impuesto_303_prorrata.
-- CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido en producción el 22/12 (cada trozo, las veces dichas; si
-- no, para) y con respaldo: las ocho funciones de arriba; y la lista de claves de tax_return_check (una más: «prorrata»).
-- Ninguna empresa de producción tiene prorrata (medido: 0 perfiles, 0 recibidas marcadas): ningún 303 ni 390 cambia. Las sociedades
-- con prorrata siguen paradas como hoy (su libro ya parte la base). No toca filas. Nada en el camino del pedido.
-- Se puede pasar dos veces (if not exists; las funciones con la marca «PRO1» no se tocan).
-- Vuelta atrás: supabase/vuelta-atras/20261222T1900_vx9386_pro1_prorrata_303.down.sql

-- 1 · Los datos ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_erp10_tipo add column if not exists prorrata boolean not null default false;
comment on column public.conta_estimacion_erp10_tipo.prorrata is
  'PRO1 · La marca ProrrataIva de ERP10 en la recibida: con prorrata especial, deduce el % del año.';

create table if not exists public.conta_prorrata_ejercicio (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  tipo text not null default 'G' check (tipo in ('G', 'E')),
  provisional_pct numeric(5,2) check (provisional_pct between 0 and 100),
  definitiva_pct numeric(5,2) check (definitiva_pct between 0 and 100 and definitiva_pct = trunc(definitiva_pct)),
  cambiado_en timestamptz not null default now(),
  cambiado_por uuid,
  cambiado_por_nombre text,
  primary key (company_id, ejercicio)
);
comment on table public.conta_prorrata_ejercicio is
  'PRO1 · La prorrata del I.V.A. de cada año: G general (todas las recibidas) o E especial (solo las marcadas), el % provisional (vacío: el definitivo del año anterior o, si no, el de Parámetros) y el definitivo.';
alter table public.conta_prorrata_ejercicio enable row level security;
revoke all on public.conta_prorrata_ejercicio from public, anon, authenticated;   -- solo por sus funciones

-- 2 · Las funciones nuevas ────────────────────────────────────────────────────────────────────────────────────────────────────
-- La prorrata de un año: si aplica (la casilla efectiva de Parámetros), su tipo y sus %. Sin aplicar, ninguna fila.
-- Un año con su último 303 PRESENTADO no se mueve: aplica lo que ese 303 llevaba (su «Lo comprobado»), aunque después se ponga, se
-- quite o se cambie la prorrata en Parámetros. «elegida»: si alguien ha elegido el tipo (este año o el anterior).
create or replace function public._conta_prorrata(p_company uuid, p_year integer)
returns table (tipo text, provisional numeric, definitiva numeric, de text, elegida boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_si boolean; v_pct numeric; v_presentado uuid; v_det jsonb;
begin
  if not public._conta_303_estimacion(p_company) then return; end if;
  select t.id into v_presentado from public.tax_return t
   where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year and t.period in ('4T', '12') and t.sequence = 1
     and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded') limit 1;
  if v_presentado is not null then
    select k.detail into v_det from public.tax_return_check k where k.tax_return_id = v_presentado and k.check_key = 'prorrata' and k.detail ? 'tipo' limit 1;
    if v_det is null then return; end if;
    return query
    select v_det ->> 'tipo', (v_det ->> 'provisional')::numeric,
           coalesce((v_det ->> 'definitiva')::numeric, (select a.definitiva_pct from public.conta_prorrata_ejercicio a where a.company_id = p_company and a.ejercicio = p_year)),
           'la del 303 presentado'::text, true;
    return;
  end if;
  -- El valor efectivo (propio o del despacho) si la base lo tiene (E5b2; staging todavía no); si no, el de la empresa.
  if to_regprocedure('public.conta_parametros_efectivos(uuid)') is not null then
    execute 'select e.vat_prorata, e.vat_prorata_pct from public.conta_parametros_efectivos($1) e' into v_si, v_pct using p_company;
  else
    select tp.vat_prorata, tp.vat_prorata_pct into v_si, v_pct from public.company_tax_profile tp where tp.company_id = p_company;
  end if;
  if not coalesce(v_si, false) then return; end if;
  return query
  select coalesce(a.tipo, b.tipo, 'G'), coalesce(a.provisional_pct, b.definitiva_pct, v_pct), a.definitiva_pct,
         case when a.provisional_pct is not null then 'puesta para ' || p_year
              when b.definitiva_pct is not null then 'la definitiva de ' || (p_year - 1) else 'la de Parámetros' end,
         a.company_id is not null or b.company_id is not null
    from (select 1) uno
    left join public.conta_prorrata_ejercicio a on a.company_id = p_company and a.ejercicio = p_year
    left join public.conta_prorrata_ejercicio b on b.company_id = p_company and b.ejercicio = p_year - 1;
end $$;
revoke all on function public._conta_prorrata(uuid, integer) from public, anon, authenticated;
grant execute on function public._conta_prorrata(uuid, integer) to service_role;

-- La [44] del último periodo: por recibida con prorrata del año, su cuota al % definitivo menos lo que se dedujo al provisional.
create or replace function public.conta_impuesto_303_prorrata(p_company uuid, p_year integer, p_period text)
returns table (caja text, valor numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_def numeric;
begin
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;
  if p_period is distinct from (case when coalesce(public.conta_impuesto_cadencia_de(p_company, '303'), 'quarterly') = 'monthly' then '12' else '4T' end) then return; end if;
  select p.definitiva into v_def from public._conta_prorrata(p_company, p_year) p;
  if v_def is null then return; end if;
  return query
  select '44'::text, q.v from (
    select coalesce(sum(round(a.tax_amount * v_def / 100, 2) - a.deductible_amount), 0) as v
      from public.conta_libro_apuntes_anio(p_company, p_year) a cross join lateral public.conta_impuesto_303_cajas(a) x
     where a.deduction_reason = 'prorrata' and cardinality(x.cajas) > 0) q   -- las que el 303 coloca
   where q.v <> 0;
end $$;
revoke all on function public.conta_impuesto_303_prorrata(uuid, integer, text) from public, anon;
grant execute on function public.conta_impuesto_303_prorrata(uuid, integer, text) to authenticated, service_role;

-- Lo que enseña la pantalla (y lee el cuadre con ERP10): la prorrata del año y la definitiva que sale de sus ventas.
create or replace function public.conta_prorrata_de(p_company uuid, p_year integer, p_con_ventas boolean default true)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_p record; v_con numeric := 0; v_sin numeric := 0; v_cero numeric := 0; v_n int := 0; v_iva numeric := 0; v_ded numeric := 0; v_cerrado boolean;
begin
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;
  select * into v_p from public._conta_prorrata(p_company, p_year);
  if not found then return jsonb_build_object('aplica', false); end if;
  if not coalesce(p_con_ventas, true) then
    return jsonb_build_object('aplica', true, 'tipo', v_p.tipo, 'provisional', v_p.provisional, 'definitiva', v_p.definitiva, 'de', v_p.de);
  end if;
  -- Con derecho a deducir (art. 94 y 104 LIVA): con cuota, a la UE, exportaciones, inversión del sujeto pasivo y localizadas fuera.
  -- Sin derecho: las exentas del art. 20 (E1) y otras (E6), y las que van al 0 % sin decir por qué (las de ERP10: en quien tiene
  -- prorrata, las exentas), que se cuentan aparte para decirlo.
  select coalesce(sum(x.tax_base) filter (where x.clase = 'con'), 0), coalesce(sum(x.tax_base) filter (where x.clase in ('sin', 'cero')), 0),
         coalesce(sum(x.tax_base) filter (where x.clase = 'cero'), 0),
         count(*) filter (where x.clase = 'recibida'), coalesce(sum(x.tax_amount) filter (where x.clase = 'recibida'), 0),
         coalesce(sum(x.deductible_amount) filter (where x.clase = 'recibida'), 0)
    into v_con, v_sin, v_cero, v_n, v_iva, v_ded
    from (select a.*, case
            when a.book not in ('issued', 'not_subject') then case when a.deduction_reason = 'prorrata' and cardinality(k.cajas) > 0 then 'recibida' end
            when a.exempt_cause in ('E2', 'E3', 'E4', 'E5') or a.qualification in ('S2', 'N2') then 'con'
            when a.exempt_cause in ('E1', 'E6') then 'sin'
            when a.qualification = 'S1' and (coalesce(a.tax_rate, 0) <> 0 or coalesce(a.tax_amount, 0) <> 0) then 'con'
            when a.source_type = 'conta_estimacion_emitida' and exists (select 1 from public.conta_estimacion_emitida e where e.id = a.source_id and to_jsonb(e) ->> 'tipo_factura_erp10' in ('5', '7')) then 'con'   -- la columna, del UEV1
            when a.qualification = 'S1' then 'cero' end as clase
            from public.conta_libro_apuntes_anio(p_company, p_year) a cross join lateral public.conta_impuesto_303_cajas(a) k) x;
  select exists (select 1 from public.tax_return t where t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year and t.period in ('4T', '12')
                    and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded')) into v_cerrado;
  return jsonb_build_object('aplica', true, 'tipo', v_p.tipo, 'provisional', v_p.provisional, 'definitiva', v_p.definitiva, 'de', v_p.de,
    'con_derecho', round(v_con, 2), 'sin_derecho', round(v_sin, 2), 'al_cero', round(v_cero, 2),
    'propuesta', case when v_con + v_sin > 0 then least(100, greatest(0, ceil(100 * v_con / (v_con + v_sin)))) end,
    'recibidas', v_n, 'iva', round(v_iva, 2), 'deducido', round(v_ded, 2), 'cerrado', v_cerrado);
end $$;
revoke all on function public.conta_prorrata_de(uuid, integer, boolean) from public, anon;
grant execute on function public.conta_prorrata_de(uuid, integer, boolean) to authenticated, service_role;

-- Guardar la prorrata de un año. Con su último 303 presentado, no se cambia (solo se apunta la definitiva, si faltaba).
create or replace function public.conta_prorrata_poner(p_company uuid, p_year integer, p_tipo text, p_provisional numeric, p_definitiva numeric, p_quien_nombre text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_c public.company; v_p record; v_cerrado boolean;
begin
  select * into v_c from public.company where id = p_company;
  if v_c.id is null or not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'La prorrata la pone un administrador o un encargado de la empresa, o su asesoría con su consentimiento.' using errcode = '42501';
  end if;
  if p_year is null or p_year not between 2000 and 2100 or p_tipo is null or p_tipo not in ('G', 'E') then
    raise exception 'Falta el año o el tipo de prorrata (general o especial).' using errcode = '22023';
  end if;
  if not exists (select 1 from public._conta_prorrata(p_company, p_year)) then
    raise exception 'Esta empresa no aplica prorrata: márcala antes en Definiciones › Parámetros.' using errcode = '22023';
  end if;
  if p_provisional not between 0 and 100 or p_definitiva not between 0 and 100 then
    raise exception 'La prorrata va de 0 a 100.' using errcode = '22023';
  end if;
  if p_definitiva <> trunc(p_definitiva) then
    raise exception 'La prorrata definitiva va sin decimales: se redondea a la unidad por exceso (art. 104 de la Ley del I.V.A.).' using errcode = '22023';
  end if;
  select * into v_p from public._conta_prorrata(p_company, p_year);
  v_cerrado := v_p.de = 'la del 303 presentado';
  if v_cerrado and (v_p.definitiva is not null or p_definitiva is null) then
    raise exception 'El último 303 de % ya está presentado: su prorrata no se cambia.', p_year using errcode = '22023';
  end if;
  -- Presentado sin decir la definitiva (un 303 hecho fuera): solo se apunta esa; el tipo y el provisional, los que llevaba.
  if v_cerrado then p_tipo := v_p.tipo; p_provisional := v_p.provisional; end if;
  insert into public.conta_prorrata_ejercicio as k (company_id, account_id, ejercicio, tipo, provisional_pct, definitiva_pct, cambiado_en, cambiado_por, cambiado_por_nombre)
  values (p_company, v_c.account_id, p_year, p_tipo, round(p_provisional, 2), p_definitiva, now(), auth.uid(), coalesce(nullif(btrim(p_quien_nombre), ''), public.conta_nombre_actor()))
  on conflict (company_id, ejercicio) do update set tipo = excluded.tipo, provisional_pct = excluded.provisional_pct, definitiva_pct = excluded.definitiva_pct,
    cambiado_en = excluded.cambiado_en, cambiado_por = excluded.cambiado_por, cambiado_por_nombre = excluded.cambiado_por_nombre;
  select * into v_p from public._conta_prorrata(p_company, p_year);
  return jsonb_build_object('texto', format('Guardado: prorrata %s de %s, %s %% provisional (%s)%s. Vuelve a calcular el 303 para verla en sus casillas.',
    case v_p.tipo when 'E' then 'especial' else 'general' end, p_year, replace(rtrim(rtrim(v_p.provisional::numeric(5,2)::text, '0'), '.'), '.', ','), v_p.de,
    case when v_p.definitiva is null then '' else format(' y %s %% definitiva', trunc(v_p.definitiva)) end));
end $$;
revoke all on function public.conta_prorrata_poner(uuid, integer, text, numeric, numeric, text) from public, anon;
grant execute on function public.conta_prorrata_poner(uuid, integer, text, numeric, numeric, text) to authenticated;

-- 3 · Una clave más en «Lo comprobado» ────────────────────────────────────────────────────────────────────────────────────────
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization', 'cut_390', 'missing_303_390',
  'unmapped_390', 'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book', 'eu_349_vs_303', 'eu_349_nif', 'eu_349_key',
  'eu_349_sales', 'eu_349_correction', 'eu_349_isp_eu', 'eu_349_cadence', 'eu_349_roi', 'eu_349_nif_form',
  'prorrata'   -- PRO1
]));

-- 4 · Las funciones que cambian ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.pro1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'PRO1: no está %.', p_firma; end if;
  if strpos(v_def, 'PRO1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'PRO1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261222T1900_vx9386_pro1_prorrata_303');
  execute v_def;
end $$;

-- 4a · Traer de ERP10: la marca, junto al TipoFactura (también de las ya traídas).
select pg_temp.pro1_cambiar('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['(account_id, company_id, ejercicio, actividad, numero, tipo_factura, recargo_eq, gasto)', '(account_id, company_id, ejercicio, actividad, numero, tipo_factura, recargo_eq, gasto, prorrata /* PRO1 */)', '1'],
  array['then (r->>''gasto'')::numeric end)', 'then (r->>''gasto'')::numeric end, coalesce((r->>''prorrata'')::boolean, false))', '1'],
  array['gasto = excluded.gasto, medido_en = now()', 'gasto = excluded.gasto, prorrata = excluded.prorrata, medido_en = now()', '1'],
  array['public.conta_estimacion_erp10_tipo.recargo_eq, public.conta_estimacion_erp10_tipo.gasto)', 'public.conta_estimacion_erp10_tipo.recargo_eq, public.conta_estimacion_erp10_tipo.gasto, public.conta_estimacion_erp10_tipo.prorrata)', '1'],
  array['is distinct from (excluded.tipo_factura, excluded.recargo_eq, excluded.gasto);', 'is distinct from (excluded.tipo_factura, excluded.recargo_eq, excluded.gasto, excluded.prorrata);', '1']
]);

-- 4b · Los apuntes del 303: la recibida con prorrata deduce su %; la base, entera. Manda su propio % deducible («Otros datos»), si lo tiene.
select pg_temp.pro1_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['  c public.company; v_desde date; v_hasta date;' || chr(10) || 'begin', '  c public.company; v_desde date; v_hasta date; v_pt text; v_pp numeric;   -- PRO1' || chr(10) || 'begin', '1'],
  array['  if not public._conta_303_estimacion(p_company) then return; end if;' || chr(10),
        '  if not public._conta_303_estimacion(p_company) then return; end if;' || chr(10) ||
        '  -- PRO1 · La prorrata del año (tipo y % provisional), si la empresa la aplica.' || chr(10) ||
        '  select p.tipo, p.provisional into v_pt, v_pp from public._conta_prorrata(p_company, p_year) p;' || chr(10), '1'],
  array['''deductible_amount'', case when s.abono then -abs(si.tax_total) else si.tax_total end,',
        '''deductible_amount'', case when pp.pct is null then case when s.abono then -abs(si.tax_total) else si.tax_total end' ||
        ' else round(case when s.abono then -abs(si.tax_total) else si.tax_total end * pp.pct / 100, 2) end,', '1'],
  array['''deduction_reason'', case when tp.recargo_eq then ''recargo_equivalencia'' end,',
        '''deduction_reason'', case when tp.recargo_eq then ''recargo_equivalencia'' when pp.pct is not null then pp.porque end,', '1'],
  array['order by x.ejercicio desc, x.numero limit 1), false) as recargo_eq) tp' || chr(10),
        'order by x.ejercicio desc, x.numero limit 1), false) as recargo_eq,' || chr(10) ||
        '                        -- PRO1 · La marca ProrrataIva de ERP10.' || chr(10) ||
        '                        coalesce((select k.prorrata from public.conta_estimacion_erp10 x' || chr(10) ||
        '                                    join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio' || chr(10) ||
        '                                                                             and k.actividad = x.actividad and k.numero = x.numero' || chr(10) ||
        '                                   where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = ''recibida''' || chr(10) ||
        '                                     and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1), false) as prorrata_erp10) tp' || chr(10), '1'],
  array['and bi.factura_compra = si.invoice_number and bi.fecha_compra = si.invoice_date) as inversion) b' || chr(10),
        'and bi.factura_compra = si.invoice_number and bi.fecha_compra = si.invoice_date) as inversion) b' || chr(10) ||
        '    cross join lateral (select case when v_pp is null or tp.recargo_eq then null' || chr(10) ||
        '                                    when si.vat_deductible_pct is not null then least(100, greatest(0, si.vat_deductible_pct))' || chr(10) ||
        '                                    when v_pt = ''G'' or coalesce(si.vat_prorrata, false) or tp.prorrata_erp10 then v_pp end as pct,' || chr(10) ||
        '                               case when si.vat_deductible_pct is not null then ''deducible_propio'' else ''prorrata'' end as porque) pp' || chr(10), '1']
]);

-- 4b2 · Sus casillas: con prorrata, una deducción de 0 € (un 0 %, o un céntimo que se queda en nada) no es «I.V.A. no deducible» (D07): su
-- base va a la [28] y entra en la regularización del 4T. Solo lo que no sale del libro de una sociedad (sin id).
select pg_temp.pro1_cambiar('public.conta_impuesto_303_cajas(public.vat_book_entry)', array[
  array['             and not (coalesce(v.deductible_amount, 0) = 0 and coalesce(v.tax_amount, 0) <> 0) then ''extranjera_sin_isp''',
        '             and not (coalesce(v.deductible_amount, 0) = 0 and coalesce(v.tax_amount, 0) <> 0 and not (v.id is null and v.deduction_reason is not distinct from ''prorrata'')) then ''extranjera_sin_isp''  -- PRO1', '1'],
  array['             and coalesce(v.deductible_amount, 0) = 0 and coalesce(v.tax_amount, 0) <> 0 then ''{}''::text[]',
        '             and coalesce(v.deductible_amount, 0) = 0 and coalesce(v.tax_amount, 0) <> 0 and not (v.id is null and v.deduction_reason is not distinct from ''prorrata'') then ''{}''::text[]  -- PRO1', '1']
]);

-- 4c · El cálculo: ya no para en estimación; la [44] en el último periodo, y dicho en «Lo comprobado».
select pg_temp.pro1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)', array[
  array['  if coalesce(p.vat_prorata, false) then v_no :=', '  if coalesce(p.vat_prorata, false) and not v_est then v_no :=', '1'],
  array['  if coalesce(p.vat_cash_basis, false) then v_no :=',
        '  -- PRO1 · En estimación sí: en el último periodo hace falta el % definitivo (la [44]).' || chr(10) ||
        '  if v_est and p_period in (''4T'', ''12'') and exists (select 1 from public._conta_prorrata(p_company, p_year) q where q.definitiva is null) then' || chr(10) ||
        '    v_no := v_no || jsonb_build_object(''motivo'', ''prorrata_definitiva'', ''texto'', ''Falta la prorrata definitiva de '' || p_year || '': ponla en «Prorrata» (Impuestos › Trimestre) y vuelve a calcular.'');' || chr(10) ||
        '  end if;' || chr(10) ||
        '  if coalesce(p.vat_cash_basis, false) then v_no :=', '1'],
  array['            union all select g.caja, g.valor from public.conta_impuesto_303_regularizacion(p_company, p_year, p_period) g) s' || chr(10),
        '            union all select g.caja, g.valor from public.conta_impuesto_303_regularizacion(p_company, p_year, p_period) g' || chr(10) ||
        '            union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g) s   -- PRO1: la [44]' || chr(10), '1'],
  array['  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10),
        '  -- PRO1 · La prorrata, dicha: de cuánto I.V.A. se deduce cuánto; o que hay marcas y la empresa no la aplica.' || chr(10) ||
        '  if v_est then' || chr(10) ||
        '    select count(distinct t.supplier_invoice_id) into v_n from public.tax_return_line t join public.supplier_invoice si on si.id = t.supplier_invoice_id' || chr(10) ||
        '     where t.tax_return_id = r.id and cardinality(t.boxes) > 0 and (coalesce(si.vat_prorrata, false) or exists (select 1 from public.conta_estimacion_erp10 x' || chr(10) ||
        '             join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio and k.actividad = x.actividad and k.numero = x.numero' || chr(10) ||
        '             where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = ''recibida'' and x.documento_id = si.id and k.prorrata));' || chr(10) ||
        '    insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)' || chr(10) ||
        '    select r.id, c.account_id, p_company, ''prorrata'', case when z.inv > 0 or (z.tipo = ''E'' and p_period in (''4T'', ''12'')) or (v_n > 0 and not z.elegida) then ''warning'' else ''ok'' end,' || chr(10) ||
        '           ''Prorrata '' || case z.tipo when ''E'' then ''especial'' else ''general'' end || '' del '' || replace(rtrim(rtrim(z.provisional::numeric(5,2)::text, ''0''), ''.''), ''.'', '','') || '' % ('' || z.de || ''): de '' ||' || chr(10) ||
        '           translate(to_char(z.iva, e), '',.'', ''.,'') || '' € de I.V.A. de '' || z.n || case when z.n = 1 then '' recibida'' else '' recibidas'' end || '' se deducen '' || translate(to_char(z.ded, e), '',.'', ''.,'') || '' €.'' ||' || chr(10) ||
        '           case when p_period in (''4T'', ''12'') and z.definitiva is not null then '' La definitiva es el '' || trunc(z.definitiva) || '' %: la [44] regulariza el año con '' ||' || chr(10) ||
        '             translate(to_char(coalesce((select g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g), 0), e), '',.'', ''.,'') || '' €.'' else '''' end ||' || chr(10) ||
        '           case when v_n > 0 and not z.elegida then '' Ojo: '' || v_n || case when v_n = 1 then '' lleva'' else '' llevan'' end || '' la marca «Prorrata I.V.A.», que es de la especial, y nadie ha elegido el tipo: elígelo en «Prorrata».'' else '''' end ||' || chr(10) ||
        '           case when z.inv > 0 then '' Hay '' || z.inv || case when z.inv = 1 then '' bien'' else '' bienes'' end || '' de inversión: su regularización de los años siguientes (la [43]) no la calcula Sumied.'' else '''' end ||' || chr(10) ||
        '           case when z.tipo = ''E'' and p_period in (''4T'', ''12'') then '' Si la opción por la prorrata especial se hace en este 303, el fichero de Sumied no la marca: preséntalo en la web de la AEAT.'' else '''' end,' || chr(10) ||
        '           jsonb_build_object(''tipo'', z.tipo, ''provisional'', z.provisional, ''definitiva'', z.definitiva, ''recibidas'', z.n, ''iva'', z.iva, ''deducido'', z.ded)' || chr(10) ||
        '      from (select q.tipo, q.provisional, q.definitiva, q.de, q.elegida, l.n, l.iva, l.ded, l.inv from public._conta_prorrata(p_company, p_year) q cross join' || chr(10) ||
        '             (select count(*) as n, coalesce(sum((t.frozen->>''cuota'')::numeric), 0) as iva, coalesce(sum((t.frozen->>''deducible'')::numeric), 0) as ded,' || chr(10) ||
        '                     count(*) filter (where t.boxes && array[''30'', ''38'']) as inv' || chr(10) ||
        '                from public.tax_return_line t where t.tax_return_id = r.id and t.frozen->>''deducida_porque'' = ''prorrata'' and cardinality(t.boxes) > 0) l) z;' || chr(10) ||
        '    if v_n > 0 and not exists (select 1 from public._conta_prorrata(p_company, p_year)) then' || chr(10) ||
        '        insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)' || chr(10) ||
        '        values (r.id, c.account_id, p_company, ''prorrata'', ''warning'', v_n || case when v_n = 1 then '' recibida lleva'' else '' recibidas llevan'' end ||' || chr(10) ||
        '                '' la marca «Prorrata I.V.A.» y la empresa no aplica prorrata (Definiciones › Parámetros): se deduce todo su I.V.A.'', jsonb_build_object(''marcadas'', v_n));' || chr(10) ||
        '    end if;' || chr(10) ||
        '  end if;' || chr(10) || chr(10) ||
        '  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10), '1']
]);

-- 4d · Lo mismo desde el libro (la pantalla y el cuadre con ERP10): la [44].
select pg_temp.pro1_cambiar('public.conta_impuesto_303_desde_libro(uuid,integer,text)', array[
  array['                     union all select g.caja, g.valor from public.conta_impuesto_303_regularizacion(p_company, p_year, p_period) g) s2' || chr(10),
        '                     union all select g.caja, g.valor from public.conta_impuesto_303_regularizacion(p_company, p_year, p_period) g' || chr(10) ||
        '                     union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g) s2   -- PRO1: la [44]' || chr(10), '1']
]);

-- 4e · El 390 por tramos: cada tramo, su parte de lo que dedujo la factura (al céntimo, la suma es la del 303); y la regularización.
select pg_temp.pro1_cambiar('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['               case when z.ab then -abs(tt.vat_amount) else tt.vat_amount end as ded' || chr(10),
        '               -- PRO1 · con prorrata (o su propio % deducible), lo deducido de la factura repartido por tramos, sin perder un céntimo.' || chr(10) ||
        '               case when (f.v).deduction_reason in (''prorrata'', ''deducible_propio'') and coalesce((f.v).tax_amount, 0) <> 0' || chr(10) ||
        '                    then round(sum(case when z.ab then -abs(tt.vat_amount) else tt.vat_amount end) over (order by tt.id) * (f.v).deductible_amount / (f.v).tax_amount, 2)' || chr(10) ||
        '                       - round((sum(case when z.ab then -abs(tt.vat_amount) else tt.vat_amount end) over (order by tt.id) - case when z.ab then -abs(tt.vat_amount) else tt.vat_amount end)' || chr(10) ||
        '                               * (f.v).deductible_amount / (f.v).tax_amount, 2)' || chr(10) ||
        '                    else case when z.ab then -abs(tt.vat_amount) else tt.vat_amount end end as ded' || chr(10), '1'],
  array['   where f.familia = ''dev'' and cardinality(f.cajas) = 4 and (f.v).book = ''issued'' and coalesce((f.v).surcharge_amount, 0) <> 0;' || chr(10),
        '   where f.familia = ''dev'' and cardinality(f.cajas) = 4 and (f.v).book = ''issued'' and coalesce((f.v).surcharge_amount, 0) <> 0' || chr(10) ||
        '  union all' || chr(10) ||
        '  -- PRO1 · La regularización por la prorrata definitiva ([522]): la [44] del último 303, el presentado si lo está.' || chr(10) ||
        '  select ''prorrata''::text, null::numeric, 0::numeric, 0::numeric, w.v, null::uuid, null::text' || chr(10) ||
        '    from (select coalesce((select coalesce(b.value, 0) from public.tax_return t left join public.tax_return_box b on b.tax_return_id = t.id and b.box = ''44''' || chr(10) ||
        '                            where t.company_id = p_company and t.form_code = ''303'' and t.fiscal_year = p_year and t.sequence = 1 and t.period in (''4T'', ''12'')' || chr(10) ||
        '                              and t.status in (''filed'', ''booked'', ''paid'', ''offset'', ''refunded'') limit 1),' || chr(10) ||
        '                          (select sum(g.valor) from public.conta_impuesto_303_prorrata(p_company, p_year,' || chr(10) ||
        '                             case when coalesce(public.conta_impuesto_cadencia_de(p_company, ''303''), ''quarterly'') = ''monthly'' then ''12'' else ''4T'' end) g)) as v' || chr(10) ||
        '           where exists (select 1 from public._conta_prorrata(p_company, p_year))) w' || chr(10) ||
        '   where w.v <> 0;' || chr(10), '1']
]);
select pg_temp.pro1_cambiar('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['    (''rect'', ''ded'', ''rect'', null, ''639'', ''62'')' || chr(10),
        '    (''rect'', ''ded'', ''rect'', null, ''639'', ''62''),' || chr(10) ||
        '    (''prorrata'', ''ded'', ''prorrata'', null, null, ''522'')   -- PRO1: entra en la [64]' || chr(10), '1']
]);
-- 4f · El fichero del 390: el apartado 12, «Prorratas» (la actividad principal, con el % definitivo).
select pg_temp.pro1_cambiar('public.conta_impuesto_390_fichero(uuid,uuid)', array[
  array['  return jsonb_build_object(' || chr(10) || '    ''ejercicio'', r.fiscal_year,',
        '  -- PRO1 · Con prorrata, hace falta la definitiva.' || chr(10) ||
        '  if exists (select 1 from public._conta_prorrata(r.company_id, r.fiscal_year) q where q.definitiva is null) then' || chr(10) ||
        '    raise exception ''Falta la prorrata definitiva de %: ponla en Impuestos › Trimestre.'', r.fiscal_year using errcode = ''22023'';' || chr(10) ||
        '  end if;' || chr(10) ||
        '  return jsonb_build_object(' || chr(10) ||
        '    ''prorrata'', (select case when (x.j->>''aplica'')::boolean then x.j || jsonb_build_object(''cnae'', (' || chr(10) ||
        '       select left(regexp_replace(coalesce(a.cnae_code, ''''), ''[^0-9A-Za-z]'', '''', ''g''), 4) from public.company_activity a' || chr(10) ||
        '        where a.company_id = r.company_id and a.ended_on is null order by a.is_main desc, a.started_on nulls last, a.created_at limit 1)) end' || chr(10) ||
        '                   from (select public.conta_prorrata_de(r.company_id, r.fiscal_year) as j) x),' || chr(10) ||
        '    ''ejercicio'', r.fiscal_year,', '1']
]);
