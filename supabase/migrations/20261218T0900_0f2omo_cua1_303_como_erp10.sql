-- supabase/migrations/20261218T0900_0f2omo_cua1_303_como_erp10.sql
-- cambia: public.tax_return_check · prueba: supabase/staging/sql/20261218_cua1_303_como_erp10_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261218_cua1_303_como_erp10_prueba.sql
-- cambia: public.conta_impuesto_303_cajas · prueba: supabase/staging/sql/20261218_cua1_303_como_erp10_prueba.sql
-- cambia: public.conta_impuesto_303_desde_libro · prueba: supabase/staging/sql/20261218_cua1_303_como_erp10_prueba.sql
-- cambia: public.conta_impuesto_303_calcular · prueba: supabase/staging/sql/20261218_cua1_303_como_erp10_prueba.sql
--
-- CUA1 · EL 303 DE UN AUTÓNOMO, AL CÉNTIMO COMO ERP10 (regla 1 de Julio, 18/12: Sumied y ERP10 son espejos).
-- Medido el 18/12 en la autónoma (run 50247567442 y 50248065429, solo lectura de ERP10): las 725 emitidas y las 75 recibidas de
-- 2026 de ERP10 están en el mismo trimestre en Sumied. Lo que no cuadraba eran tres reglas:
--   1. LO NO DECLARADO PASA AL SIGUIENTE. ERP10 calcula un trimestre como su libro MÁS lo que el libro de los trimestres ya
--      presentados del año tiene de más (o de menos) frente a lo presentado. El 3T presentado llevaba en la [07] 5.730,24 menos
--      que el libro y ninguna [150]: el borrador del 4T de ERP10 da [07] 22.289,93 = 16.559,69 + 5.730,24, [09] 4.680,87 =
--      3.477,52 + 1.203,35 y [150] −582,51. Nueva conta_impuesto_303_regularizacion; el cálculo y «desde el libro» la suman.
--      Solo en estimación (_conta_303_estimacion), por trimestres, dentro del año; lo presentado no se toca.
--   2. EL 0 %, EN LA [150]. La rectificativa 2026/2/6 (−582,51 al 0 %) no tenía casilla en Sumied; ERP10 la lleva a la [150]/[152].
--   3. LA AUTOLIQUIDADA, EN LA CASILLA DE ERP10. ERP10 guarda cada recibida con su TipoFactura: 5 (intracomunitaria: [10]/[11] y
--      [36]/[37]) o 7 (inversión del sujeto pasivo: [12]/[13] y [28]/[29]). Sumied lo decidía por el país (Google Ireland, UE,
--      a la [10]; ERP10 la tiene en la [12]). Nueva tabla conta_estimacion_erp10_tipo (el TipoFactura de cada recibida de ERP10,
--      por su clave ejercicio + actividad + número); la recibida que no lo tiene
--      toma la de la última recibida de ERP10 del mismo proveedor (mismo NIF), y si no hay ninguna, la del país (como hasta hoy).
--      Se rellena la de las 75 recibidas de 2026 de la autónoma, medidas el 18/12.
-- Con las tres, el libro de 1T, 2T y 3T da lo presentado casilla a casilla salvo la [07]/[09]/[150] del 3T, y el 4T da lo de ERP10
-- (salvo las recibidas que solo están en Sumied: aún no se mandan a ERP10, SYN2b).
--
-- CAMBIA en caliente, misma firma, por sustitución de texto medido (cuerpos de partida = producción 18/12), con respaldo. Se puede
-- pasar dos veces. Las filas: solo las de la tabla nueva (75 recibidas de la autónoma). Ningún 303 calculado cambia hasta que una
-- persona pulsa «Calcular». Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261218T0900_0f2omo_cua1_303_como_erp10.down.sql

-- ── 0 · El TipoFactura de ERP10 de cada recibida, y la comprobación nueva ──────────────────────────────────────────
create table if not exists public.conta_estimacion_erp10_tipo (
  -- Sin claves ajenas a accounts y company a propósito: crearlas bloquea esas dos tablas, y en staging chocó (deadlock) con
  -- lo que escribía en ellas a la vez. Las filas son de ERP10 y se leen siempre por la empresa.
  account_id   uuid not null,
  company_id   uuid not null,
  ejercicio    int not null check (ejercicio between 2000 and 2100),
  actividad    int not null check (actividad between 0 and 9999),
  numero       int not null check (numero > 0),
  tipo_factura smallint not null,
  medido_en    timestamptz not null default now(),
  primary key (company_id, ejercicio, actividad, numero)
);
comment on table public.conta_estimacion_erp10_tipo is
  'CUA1 · El TipoFactura de ERP10 de una recibida de estimación (5 intracomunitaria, 7 inversión del sujeto pasivo, 1 normal…), por su clave de ERP10 (la de conta_estimacion_erp10, tipo recibida): decide su casilla del 303, como en ERP10.';
alter table public.conta_estimacion_erp10_tipo enable row level security;   -- solo la leen funciones security definer
revoke all on public.conta_estimacion_erp10_tipo from public, anon, authenticated;

alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180',
  'regularization'   -- CUA1
]));

-- ── 1 · El TipoFactura de las 75 recibidas de 2026 de la autónoma (ERP10, actividad 2, leído el 18/12, run 50248065429) ─
-- 26 autoliquidadas (5 o 7); las otras 49, normales (1).
insert into public.conta_estimacion_erp10_tipo (account_id, company_id, ejercicio, actividad, numero, tipo_factura)
select 'f4e8032d-510a-4e57-914c-4b67732d8655', 'dc43e21d-2992-4eb3-a378-c867f86d6644', 2026, 2, n.n, coalesce(v.tf, 1)
  from generate_series(1, 75) n(n)
  left join (values (1, 5), (2, 5), (3, 5), (4, 5), (9, 5), (10, 5), (12, 7), (15, 5), (16, 5), (22, 5), (23, 5), (24, 5), (25, 5),
                    (26, 7), (32, 7), (42, 5), (43, 7), (44, 5), (45, 5), (49, 5), (50, 5), (51, 7), (59, 5), (61, 5), (62, 5), (63, 7)) v(numero, tf)
    on v.numero = n.n
 where exists (select 1 from public.company where id = 'dc43e21d-2992-4eb3-a378-c867f86d6644')
on conflict (company_id, ejercicio, actividad, numero) do nothing;

-- ── 2 · El libro de un periodo, por casillas (lo que ya hacía «desde el libro», sin lo de antes) ─────────────────────
create or replace function public._conta_303_libro_por_casilla(p_company uuid, p_year int, p_period text)
returns table (caja text, valor numeric)
language sql stable security definer set search_path = public as $$
  with l as (
    select v.tax_base as base, v.tax_amount as cuota, v.deductible_amount as ded, v.book as libro, x.cajas
      from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) v
      cross join lateral public.conta_impuesto_303_cajas(v) x
  ), s as (
    select cajas[1] as caja, base as valor from l where cardinality(cajas) >= 1
    union all select cajas[2], case when libro = 'issued' then cuota else ded end from l where cardinality(cajas) = 2
    union all select cajas[2], cuota from l where cardinality(cajas) = 4
    union all select cajas[3], base from l where cardinality(cajas) = 4
    union all select cajas[4], ded from l where cardinality(cajas) = 4
  )
  select caja, round(sum(valor), 2) from s where caja is not null group by caja
$$;
revoke all on function public._conta_303_libro_por_casilla(uuid, integer, text) from public, anon, authenticated;

-- ── 3 · Lo no declarado de los trimestres ya presentados del año (como ERP10) ────────────────────────────────────────
-- Por cada casilla de importe de la liquidación: lo que dice HOY el libro de los trimestres anteriores del mismo año que están
-- presentados, menos lo que se presentó. Solo estimación (lo medido en ERP10), solo trimestres (2T a 4T).
create or replace function public.conta_impuesto_303_regularizacion(p_company uuid, p_year int, p_period text)
returns table (caja text, valor numeric)
language plpgsql stable security definer set search_path = public as $$
declare c public.company;
begin
  select * into c from public.company where id = p_company;
  if c.id is null or p_period !~ '^[2-4]T$' or not public._conta_303_estimacion(p_company) then return; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;
  return query
  with antes as (
    select t.id, t.period from public.tax_return t
     where t.account_id = c.account_id and t.company_id = p_company and t.form_code = '303' and t.fiscal_year = p_year
       and t.sequence = 1 and t.period ~ '^[1-4]T$' and left(t.period, 1)::int < left(p_period, 1)::int
       and t.status in ('filed', 'booked', 'paid', 'offset', 'refunded')
  ), libro as (
    select l.caja, sum(l.valor) as valor from antes a cross join lateral public._conta_303_libro_por_casilla(p_company, p_year, a.period) l group by l.caja
  ), presentado as (
    select b.box as caja, sum(b.value) as valor from antes a join public.tax_return_box b on b.tax_return_id = a.id and b.account_id = c.account_id
     where b.value is not null group by b.box
  ), k(caja) as (
    select unnest(array['150', '152', '165', '167', '01', '03', '153', '155', '04', '06', '07', '09', '10', '11', '12', '13', '14', '15',
                        '156', '158', '168', '170', '16', '18', '19', '21', '22', '24', '25', '26',
                        '28', '29', '30', '31', '32', '33', '34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44'])
  )
  select k.caja, round(coalesce(l.valor, 0) - coalesce(p.valor, 0), 2)
    from k left join libro l on l.caja = k.caja left join presentado p on p.caja = k.caja
   where round(coalesce(l.valor, 0) - coalesce(p.valor, 0), 2) <> 0;
end $$;
revoke all on function public.conta_impuesto_303_regularizacion(uuid, integer, text) from public, anon;
grant execute on function public.conta_impuesto_303_regularizacion(uuid, integer, text) to authenticated;

-- ── 4 · Los cambios en caliente ────────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.cua1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if strpos(v_def, 'CUA1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'CUA1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261218T0900_0f2omo_cua1_303_como_erp10');
  execute v_def;
end $$;

-- 4a · Los apuntes: la emitida al 0 % es S1 (va a la [150]); la autoliquidada, en la casilla que le da ERP10.
select pg_temp.cua1_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['''qualification'', case when coalesce((t.x ->> ''pct'')::numeric, 0) > 0 then ''S1'' end,',
        '''qualification'', ''S1'',  /* CUA1: también al 0 %, que ERP10 lleva a la [150] */', '1'],
  array['''XI'') as ue) al' || chr(10),
        '''XI'') as ue) al9' || chr(10) ||
        '    -- CUA1: la casilla de la autoliquidada, la de ERP10: su TipoFactura (7 inversión del sujeto pasivo, 5 intracomunitaria) o,' || chr(10) ||
        '    -- si no lo tiene, el de la última recibida de ERP10 del mismo proveedor (mismo NIF); sin ninguna, por el país.' || chr(10) ||
        '    cross join lateral (select al9.autoliquidada, al9.pais, al9.ue,' || chr(10) ||
        '                               coalesce(case (select k.tipo_factura from public.conta_estimacion_erp10 x' || chr(10) ||
        '                                               join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio' || chr(10) ||
        '                                                                                        and k.actividad = x.actividad and k.numero = x.numero' || chr(10) ||
        '                                               left join public.supplier_invoice s2 on s2.id = x.documento_id and s2.account_id = x.account_id' || chr(10) ||
        '                                              where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = ''recibida''' || chr(10) ||
        '                                                and k.tipo_factura in (5, 7)' || chr(10) ||
        '                                                and (x.documento_id = si.id or (nullif(btrim(si.issuer_tax_id), '''') is not null' || chr(10) ||
        '                                                                                and s2.issuer_tax_id = si.issuer_tax_id))' || chr(10) ||
        '                                              order by (x.documento_id = si.id) desc, s2.invoice_date desc nulls last limit 1)' || chr(10) ||
        '                                        when 7 then false when 5 then true end, al9.ue) as intra) al' || chr(10), '1'],
  array['al.autoliquidada and al.ue then ''09''', 'al.autoliquidada and al.intra then ''09''', '1'],
  array['al.autoliquidada and not al.ue,', 'al.autoliquidada and not al.intra,', '1']
]);

-- 4b · Las casillas: la venta al 0 % va a la [150]/[152], como ERP10.
select pg_temp.cua1_cambiar('public.conta_impuesto_303_cajas(public.vat_book_entry)', array[
  array['v.tax_rate not in (4, 10, 21) then ''tipo''', 'v.tax_rate not in (0, 4, 10, 21) then ''tipo''', '1'],
  array['case v.tax_rate when 4 then array[''01'', ''03'']',
        'case v.tax_rate when 0 then array[''150'', ''152''] /* CUA1: el 0 %, en la [150], como ERP10 */ when 4 then array[''01'', ''03'']', '1']
]);

-- 4c · «Desde el libro» (lo comprobado del trimestre): con lo no declarado de antes.
select pg_temp.cua1_cambiar('public.conta_impuesto_303_desde_libro(uuid,integer,text)', array[
  array['), b as (select caja, round(sum(valor), 2) as valor from s where caja is not null group by caja)',
        '), b as (select caja, round(sum(valor), 2) as valor' || chr(10) ||
        '               from (select caja, valor from s' || chr(10) ||
        '                     -- CUA1: lo no declarado de los trimestres ya presentados del año, como ERP10.' || chr(10) ||
        '                     union all select g.caja, g.valor from public.conta_impuesto_303_regularizacion(p_company, p_year, p_period) g) s2' || chr(10) ||
        '              where caja is not null group by caja)', '1'],
  array['''46'', v27 - v45, ''no_sabe'', v_no);',
        '''46'', v27 - v45, ''no_sabe'', v_no,' || chr(10) ||
        '                            ''regularizacion'', coalesce((select jsonb_object_agg(g.caja, g.valor) from public.conta_impuesto_303_regularizacion(p_company, p_year, p_period) g), ''{}''));', '1']
]);

-- 4d · El cálculo: con lo no declarado de antes, y dicho en lo comprobado.
select pg_temp.cua1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)', array[
  array['            union all select boxes[4], ded from l where cardinality(boxes) = 4) s' || chr(10),
        '            union all select boxes[4], ded from l where cardinality(boxes) = 4' || chr(10) ||
        '            -- CUA1: lo no declarado de los trimestres ya presentados del año (su libro de hoy menos lo presentado), como ERP10.' || chr(10) ||
        '            union all select g.caja, g.valor from public.conta_impuesto_303_regularizacion(p_company, p_year, p_period) g) s' || chr(10), '1'],
  array['  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10),
        '  -- CUA1: lo no declarado de antes, dicho (no frena: ERP10 lo hace igual).' || chr(10) ||
        '  select coalesce(jsonb_object_agg(g.caja, g.valor), ''{}'') into v_det from public.conta_impuesto_303_regularizacion(p_company, p_year, p_period) g;' || chr(10) ||
        '  if v_det <> ''{}''::jsonb then' || chr(10) ||
        '    insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)' || chr(10) ||
        '    values (r.id, c.account_id, p_company, ''regularization'', ''ok'',' || chr(10) ||
        '            ''Lleva lo que no se declaró en los trimestres ya presentados del año (su libro de hoy menos lo presentado), como ERP10: '' ||' || chr(10) ||
        '            (select string_agg(''['' || k || ''] '' || translate(to_char(v::numeric, e), '',.'', ''.,'') || '' €'', '', '' order by k) from jsonb_each_text(v_det) t(k, v)) || ''.'',' || chr(10) ||
        '            jsonb_build_object(''casillas'', v_det));' || chr(10) ||
        '  end if;' || chr(10) ||
        '' || chr(10) ||
        '  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10), '1']
]);

do $$ begin
  if strpos(pg_get_functiondef('public.conta_impuesto_303_apuntes(uuid,integer,text)'::regprocedure), 'CUA1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_cajas(public.vat_book_entry)'::regprocedure), 'CUA1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_desde_libro(uuid,integer,text)'::regprocedure), 'CUA1') = 0
     or strpos(pg_get_functiondef('public.conta_impuesto_303_calcular(uuid,integer,text)'::regprocedure), 'CUA1') = 0 then
    raise exception 'CUA1: no han quedado cambiadas las cuatro funciones.';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('conta_impuesto_303_apuntes', 'conta_impuesto_303_cajas',
        'conta_impuesto_303_desde_libro', 'conta_impuesto_303_calcular', 'conta_impuesto_303_regularizacion', '_conta_303_libro_por_casilla')) <> 6 then
    raise exception 'CUA1: hay una sobrecarga de alguna de las funciones del 303.';
  end if;
end $$;
