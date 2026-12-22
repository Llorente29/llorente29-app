-- supabase/migrations/20261223T0010_qmbbje_caj1_proveedor_en_caja.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.conta_impuesto_303_calcular · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.conta_impuesto_303_desde_libro · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public._conta_303_libro_por_casilla · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public._conta_390_lineas · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.conta_impuesto_390_casillas · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
-- cambia: public.tax_return_check · prueba: supabase/staging/sql/20261223_caj1_proveedor_en_caja_prueba.sql
--
-- CAJ1 · LAS FACTURAS DE UN PROVEEDOR ACOGIDO AL CRITERIO DE CAJA, EN EL 303 Y EL 390 DE UN AUTÓNOMO EN ESTIMACIÓN. Medido en ERP10 el
-- 22/12 (sonda caj1): de 364 autónomos leídos por el semáforo, ninguno está acogido (0 emitidas con CriterioCaja); tres reciben facturas
-- de un proveedor acogido (la marca CriterioCaja de la recibida): 9 y 1 de 2025 y 5 de 2026, todas sin fecha de pago. Hasta hoy Sumied
-- no leía la marca y las deducía por la fecha de la factura. El régimen propio del autónomo (el que cobra y declara al cobrar) no se
-- construye: sigue parado en el 303 («La empresa está en el criterio de caja»), porque no lo usa nadie.
-- La ley (arts. 163 terdecies a sexiesdecies de la Ley 37/1992 e instrucciones del 303 y del 390), para quien recibe esas facturas:
--   · su I.V.A. se deduce al PAGARLAS y, si no se pagan, el 31 de diciembre del año siguiente al de la operación;
--   · en el 303 del periodo de la factura, su base y su cuota van a la [74] y la [75] (informativas); en el 390, a la [656] y la [657];
--   · no alcanza a las intracomunitarias ni a la inversión del sujeto pasivo.
-- Un pago a medias no deduce hasta que se completa (la ley deja deducir la parte pagada: se deduce después, nunca de más).
--
-- LO PRESENTADO NO SE MUEVE: solo cuenta desde 2026 y solo si el 303 del periodo de la factura no está presentado sin la [74]. Si se
-- presentó sin ella, esas facturas ya se dedujeron por su fecha, y así se quedan. 2025, igual que hasta hoy.
-- Lo que se dedujo en un año cerrado queda escrito en «Lo comprobado» de su último 303 (la lista «deducidas»): una fecha de pago puesta
-- o cambiada después no la deduce dos veces ni la pierde (pasa al primer 303 del año siguiente).
--
-- AÑADE: la columna conta_estimacion_erp10_tipo.criterio_caja (la marca de ERP10; falso) y las funciones _conta_303_caja_docs,
-- _conta_303_caja_apuntes y conta_impuesto_303_caja.
-- CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido en producción el 22/12 (cada trozo, las veces dichas; si
-- no, para) y con respaldo: las siete funciones de arriba; y la lista de claves de tax_return_check (una más: «cash_basis_supplier»).
-- El apunte de la recibida sigue en su fecha, con su base y su cuota y 0 deducible: el 347, el 349 y las reglas de modelos no cambian.
-- Ninguna fila cambia: la marca nace en falso y se rellena con «Traer de ERP10». Nada en el camino del pedido.
-- Va encima de PRO1 (1900): para deshacer PRO1, antes esta.
-- Se puede pasar dos veces (if not exists; las funciones con la marca «CAJ1» no se tocan).
-- Vuelta atrás: supabase/vuelta-atras/20261223T0010_qmbbje_caj1_proveedor_en_caja.down.sql

-- 1 · El dato ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_erp10_tipo add column if not exists criterio_caja boolean not null default false;
comment on column public.conta_estimacion_erp10_tipo.criterio_caja is
  'CAJ1 · La marca CriterioCaja de ERP10 en la recibida: su proveedor está en el criterio de caja y su I.V.A. se deduce al pagarla.';

-- 2 · Las funciones nuevas ────────────────────────────────────────────────────────────────────────────────────────────────────
-- Las recibidas marcadas de una empresa: su día, el del pago completo (si se sabe) y el día en que su I.V.A. se deduce.
create or replace function public._conta_303_caja_docs(p_company uuid)
returns table (doc uuid, dia date, pagada date, deduce date)
language sql stable security definer set search_path = public as $$
  with marcadas as (
    select distinct x.documento_id from public.conta_estimacion_erp10_tipo k
      join public.conta_estimacion_erp10 x on x.company_id = k.company_id and x.ejercicio = k.ejercicio and x.actividad = k.actividad and x.numero = k.numero
     where k.company_id = p_company and k.criterio_caja and x.tipo = 'recibida'
  ), d as (
    select si.id, si.invoice_date as dia, make_date(extract(year from si.invoice_date)::int + 1, 12, 31) as tope,
           -- Pagada entera: con fecha y, si se sabe cuánto, al menos su total.
           (select g.cobro_fecha from public.conta_estimacion_grupo g
             where g.account_id = si.account_id and g.company_id = si.company_id and g.documento = 'recibida' and g.documento_id = si.id
               and (g.cobro_importe is null or abs(g.cobro_importe) >= abs(coalesce(si.grand_total, 0)) - 0.005) limit 1) as pagada
      from marcadas m join public.supplier_invoice si on si.id = m.documento_id and si.company_id = p_company
     where si.invoice_date is not null
  ), t as (
    select d.*, case when d.pagada is null then d.tope else least(greatest(d.pagada, d.dia), d.tope) end as cuando from d
  ), cerrados as (   -- los años cerrados con su lista: el último 303 presentado
    select c.fiscal_year as anio, k.detail -> 'deducidas' as ids
      from public.tax_return c join public.tax_return_check k on k.tax_return_id = c.id and k.check_key = 'cash_basis_supplier' and k.detail ? 'deducidas'
     where c.company_id = p_company and c.form_code = '303' and c.period in ('4T', '12') and c.sequence = 1
       and c.status in ('filed', 'booked', 'paid', 'offset', 'refunded')
  )
  select t.id, t.dia, t.pagada,
         case when s.en is not null then case when extract(year from t.cuando)::int = s.en then t.cuando else make_date(s.en, 12, 31) end
              when s.falta is not null then make_date(s.falta + 1, 1, 1)
              else t.cuando end
    from t cross join lateral (
      select (select min(c.anio) from cerrados c where c.ids ? t.id::text) as en,
             -- Tocaba en un año ya cerrado que no la llevó: al siguiente que siga abierto.
             (select max(c.anio) from cerrados c where c.anio >= extract(year from t.cuando)::int
                and exists (select 1 from cerrados e where e.anio = extract(year from t.cuando)::int)) as falta) s
$$;
revoke all on function public._conta_303_caja_docs(uuid) from public, anon, authenticated;
grant execute on function public._conta_303_caja_docs(uuid) to service_role;

-- Los apuntes cuyo I.V.A. se deduce entre dos días, ya con su deducible: los de su periodo que el 303 lleva en criterio de caja.
create or replace function public._conta_303_caja_apuntes(p_company uuid, p_desde date, p_hasta date)
returns setof public.vat_book_entry
language plpgsql stable security definer set search_path = public as $$
declare v_docs uuid[]; v_mensual boolean;
begin
  if not exists (select 1 from public.conta_estimacion_erp10_tipo k where k.company_id = p_company and k.criterio_caja) then return; end if;
  select array_agg(d.doc) into v_docs from public._conta_303_caja_docs(p_company) d where d.deduce between p_desde and p_hasta;
  if v_docs is null then return; end if;
  v_mensual := coalesce(public.conta_impuesto_cadencia_de(p_company, '303'), 'quarterly') = 'monthly';
  return query
  select w.* from (select distinct extract(year from d.dia)::int as anio,
                          case when v_mensual then to_char(d.dia, 'MM') else extract(quarter from d.dia)::int || 'T' end as per
                     from public._conta_303_caja_docs(p_company) d where d.doc = any (v_docs)) p
    cross join lateral public.conta_impuesto_303_apuntes(p_company, p.anio, p.per) v
    cross join lateral jsonb_populate_record(v, jsonb_build_object('deductible_amount', v.tax_amount, 'deduction_reason', null)) w
   where v.id is null and v.source_type = 'supplier_invoice' and v.deduction_reason = 'criterio_caja' and v.source_id = any (v_docs);
end $$;
revoke all on function public._conta_303_caja_apuntes(uuid, date, date) from public, anon, authenticated;
grant execute on function public._conta_303_caja_apuntes(uuid, date, date) to service_role;

-- Las casillas del periodo: [74]/[75], las facturas de este periodo; [28]/[29] (o [30]/[31]), las que se deducen en él, sean de cuando sean.
create or replace function public.conta_impuesto_303_caja(p_company uuid, p_year integer, p_period text)
returns table (caja text, valor numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_desde date; v_hasta date;
begin
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conta_estimacion_erp10_tipo k where k.company_id = p_company and k.criterio_caja) then return; end if;
  select * into v_desde, v_hasta from public.conta_impuesto_periodo_fechas(p_year, p_period);
  return query
  select q.c, sum(q.v) from (
    select k.c, k.v from public.conta_impuesto_303_apuntes(p_company, p_year, p_period) a
      cross join lateral (values ('74'::text, a.tax_base), ('75'::text, a.tax_amount)) k(c, v)
     where a.id is null and a.deduction_reason = 'criterio_caja'
    union all
    select k.c, k.v from public._conta_303_caja_apuntes(p_company, v_desde, v_hasta) a
      cross join lateral public.conta_impuesto_303_cajas(a) x
      cross join lateral (values (x.cajas[1], a.tax_base), (x.cajas[2], a.deductible_amount)) k(c, v)
     where cardinality(x.cajas) = 2) q
   group by q.c having sum(q.v) <> 0;
end $$;
revoke all on function public.conta_impuesto_303_caja(uuid, integer, text) from public, anon;
grant execute on function public.conta_impuesto_303_caja(uuid, integer, text) to authenticated, service_role;

-- 3 · Una clave más en «Lo comprobado» ────────────────────────────────────────────────────────────────────────────────────────
do $$
declare v_viva text := (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conname = 'tax_return_check_check_key_check' and c.conrelid = 'public.tax_return_check'::regclass);
begin
  -- Si otra rama añadió una clave después de medir, no se le quita.
  if (select count(*) from regexp_matches(v_viva, '''[a-z0-9_]+''', 'g')) <> 38 + (strpos(v_viva, '''cash_basis_supplier''') > 0)::int then
    raise exception 'CAJ1: la lista de claves de tax_return_check no es la medida: no se toca. %', v_viva;
  end if;
end $$;
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization', 'cut_390', 'missing_303_390',
  'unmapped_390', 'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book', 'eu_349_vs_303', 'eu_349_nif', 'eu_349_key',
  'eu_349_sales', 'eu_349_correction', 'eu_349_isp_eu', 'eu_349_cadence', 'eu_349_roi', 'eu_349_nif_form', 'prorrata',
  'cash_basis_supplier'   -- CAJ1
]));

-- 4 · Las funciones que cambian ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.caj1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'CAJ1: no está %.', p_firma; end if;
  if strpos(v_def, 'CAJ1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'CAJ1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261223T0010_qmbbje_caj1_proveedor_en_caja');
  execute v_def;
end $$;

-- 4a · Traer de ERP10: la marca, junto a las otras (también de las ya traídas).
select pg_temp.caj1_cambiar('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['recargo_eq, gasto, prorrata /* PRO1 */)', 'recargo_eq, gasto, prorrata /* PRO1 */, criterio_caja /* CAJ1 */)', '1'],
  array['coalesce((r->>''prorrata'')::boolean, false))', 'coalesce((r->>''prorrata'')::boolean, false), coalesce((r->>''criterio_caja'')::boolean, false))', '1'],
  array['prorrata = excluded.prorrata, medido_en = now()', 'prorrata = excluded.prorrata, criterio_caja = excluded.criterio_caja, medido_en = now()', '1'],
  array['public.conta_estimacion_erp10_tipo.prorrata)', 'public.conta_estimacion_erp10_tipo.prorrata, public.conta_estimacion_erp10_tipo.criterio_caja)', '1'],
  array['excluded.gasto, excluded.prorrata);', 'excluded.gasto, excluded.prorrata, excluded.criterio_caja);', '1']
]);

-- 4b · Los apuntes del 303: la recibida en criterio de caja sigue en su fecha con 0 deducible; lo deducido lo pone conta_impuesto_303_caja.
select pg_temp.caj1_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['v_pt text; v_pp numeric;   -- PRO1' || chr(10), 'v_pt text; v_pp numeric;   -- PRO1' || chr(10) ||
        '  v_caja boolean := false;   -- CAJ1' || chr(10), '1'],
  array['  select p.tipo, p.provisional into v_pt, v_pp from public._conta_prorrata(p_company, p_year) p;' || chr(10),
        '  select p.tipo, p.provisional into v_pt, v_pp from public._conta_prorrata(p_company, p_year) p;' || chr(10) ||
        '  -- CAJ1 · Las de un proveedor en criterio de caja, desde 2026 y si el 303 de este periodo no está presentado sin la [74] (entonces ya' || chr(10) ||
        '  -- se dedujeron por su fecha, y así se quedan).' || chr(10) ||
        '  v_caja := p_year >= 2026 and exists (select 1 from public.conta_estimacion_erp10_tipo k where k.company_id = p_company and k.criterio_caja)' || chr(10) ||
        '            and not exists (select 1 from public.tax_return t where t.company_id = p_company and t.form_code = ''303'' and t.fiscal_year = p_year and t.period = p_period' || chr(10) ||
        '                               and t.sequence = 1 and t.status in (''filed'', ''booked'', ''paid'', ''offset'', ''refunded'')' || chr(10) ||
        '                               and not exists (select 1 from public.tax_return_box b where b.tax_return_id = t.id and b.box = ''74'' and coalesce(b.value, 0) <> 0));' || chr(10), '1'],
  array['''deductible_amount'', case when pp.pct is null then', '''deductible_amount'', case when cj.si then 0 when pp.pct is null then', '1'],
  array['when tp.recargo_eq then ''recargo_equivalencia'' when pp.pct is not null', 'when tp.recargo_eq then ''recargo_equivalencia'' when cj.si then ''criterio_caja'' when pp.pct is not null', '1'],
  array['order by x.ejercicio desc, x.numero limit 1), false) as prorrata_erp10) tp' || chr(10),
        'order by x.ejercicio desc, x.numero limit 1), false) as prorrata_erp10,' || chr(10) ||
        '                        -- CAJ1 · La marca CriterioCaja de ERP10.' || chr(10) ||
        '                        v_caja and coalesce((select k.criterio_caja from public.conta_estimacion_erp10 x' || chr(10) ||
        '                                    join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio' || chr(10) ||
        '                                                                             and k.actividad = x.actividad and k.numero = x.numero' || chr(10) ||
        '                                   where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = ''recibida''' || chr(10) ||
        '                                     and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1), false) as caja_erp10) tp' || chr(10), '1'],
  array['    cross join lateral (select case when v_pp is null or tp.recargo_eq then null' || chr(10),
        '    -- CAJ1 · El régimen no alcanza a la autoliquidada; un abono, la de recargo y la que no va al 303, como siempre.' || chr(10) ||
        '    cross join lateral (select tp.caja_erp10 and not tp.recargo_eq and coalesce(si.surcharge_total, 0) = 0 and not al.autoliquidada and not s.abono and si.tax_total > 0' || chr(10) ||
        '                               and not coalesce(si.exclude_from_vat_return, false) and not coalesce(si.deduction_rectification, false) as si) cj' || chr(10) ||
        '    cross join lateral (select case when v_pp is null or tp.recargo_eq then null' || chr(10), '1']
]);

-- 4c · El cálculo: sus casillas, y dicho en «Lo comprobado».
select pg_temp.caj1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)', array[
  array['  if coalesce(p.vat_cash_basis, false) then v_no :=',
        '  -- CAJ1 · Prorrata y proveedor en criterio de caja a la vez: nadie lo tiene; se dice y no se calcula a medias.' || chr(10) ||
        '  if v_est and exists (select 1 from public._conta_prorrata(p_company, p_year)) and exists (select 1 from public.conta_impuesto_303_caja(p_company, p_year, p_period)) then' || chr(10) ||
        '    v_no := v_no || jsonb_build_object(''motivo'', ''caja_y_prorrata'', ''texto'', ''La empresa aplica prorrata y tiene facturas de un proveedor en criterio de caja: Sumied todavía no declara las dos cosas juntas.'');' || chr(10) ||
        '  end if;' || chr(10) ||
        '  if coalesce(p.vat_cash_basis, false) then v_no :=', '1'],
  array['            union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g) s   -- PRO1: la [44]' || chr(10),
        '            union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g   -- PRO1: la [44]' || chr(10) ||
        '            union all select g.caja, g.valor from public.conta_impuesto_303_caja(p_company, p_year, p_period) g) s   -- CAJ1' || chr(10), '1'],
  array['  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10),
        '  -- CAJ1 · Las de un proveedor en criterio de caja, dichas: cuánto I.V.A. había por deducir = lo que se deduce aquí + lo que queda.' || chr(10) ||
        '  if v_est and exists (select 1 from public.conta_estimacion_erp10_tipo k where k.company_id = p_company and k.criterio_caja) then' || chr(10) ||
        '    insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)' || chr(10) ||
        '    select r.id, c.account_id, p_company, ''cash_basis_supplier'', case when z.sin_fecha + z.abonos + z.sin_marca > 0 then ''warning'' else ''ok'' end,' || chr(10) ||
        '           ''Facturas de un proveedor en criterio de caja: '' || translate(to_char(z.ded + z.queda, e), '',.'', ''.,'') || '' € de I.V.A. por deducir de '' || (z.n_ded + z.n_queda) || case when z.n_ded + z.n_queda = 1 then '' factura'' else '' facturas'' end ||' || chr(10) ||
        '           '': '' || translate(to_char(z.ded, e), '',.'', ''.,'') || '' € se deducen en este 303 ('' || z.n_ded || '') y '' || translate(to_char(z.queda, e), '',.'', ''.,'') || '' € quedan para cuando se paguen ('' || z.n_queda || '').'' ||' || chr(10) ||
        '           case when z.n74 > 0 then '' Las de este periodo ('' || z.n74 || ''), en la [74] y la [75].'' else '''' end ||' || chr(10) ||
        '           case when z.sin_fecha > 0 then '' Sin fecha de pago: '' || z.sin_fecha || ''. Si ya están pagadas, ponla en Facturas › Recibidas y vuelve a calcular; si no se pagan, se deducen el 31 de diciembre del año siguiente al de la factura.'' else '''' end ||' || chr(10) ||
        '           case when z.a_medias > 0 then '' Pagadas a medias: '' || z.a_medias || '', se deducen al completar el pago.'' else '''' end ||' || chr(10) ||
        '           case when z.abonos > 0 then '' Ojo: '' || z.abonos || case when z.abonos = 1 then '' abono marcado resta'' else '' abonos marcados restan'' end || '' por su fecha.'' else '''' end ||' || chr(10) ||
        '           case when z.sin_marca > 0 then '' Ojo: '' || z.sin_marca || case when z.sin_marca = 1 then '' factura'' else '' facturas'' end || '' de este periodo del mismo proveedor sin la marca: se deduce por su fecha. Si también es de criterio de caja, márcala en ERP10 y vuelve a traerla.'' else '''' end,' || chr(10) ||
        '           jsonb_build_object(''facturas'', z.n74, ''se_deducen'', z.n_ded, ''iva_deducido'', z.ded, ''quedan'', z.n_queda, ''iva_pendiente'', z.queda, ''sin_fecha'', z.sin_fecha, ''deducidas'', z.lista)' || chr(10) ||
        '      from (select (select count(*) from public.tax_return_line t where t.tax_return_id = r.id and t.vat_book_entry_id is null and t.frozen->>''deducida_porque'' = ''criterio_caja'') as n74,' || chr(10) ||
        '                   dd.n as n_ded, dd.cuota as ded, qq.n as n_queda, qq.cuota as queda, qq.sin_fecha, qq.a_medias,' || chr(10) ||
        '                   (select count(*) from public.tax_return_line t join public.supplier_invoice si on si.id = t.supplier_invoice_id' || chr(10) ||
        '                     where t.tax_return_id = r.id and si.doc_kind = ''credit_note'' and si.id in (select d.doc from public._conta_303_caja_docs(p_company) d)) as abonos,' || chr(10) ||
        '                   (select count(*) from public.tax_return_line t join public.supplier_invoice si on si.id = t.supplier_invoice_id' || chr(10) ||
        '                     where t.tax_return_id = r.id and p_year >= 2026 and cardinality(t.boxes) = 2 and nullif(btrim(si.issuer_tax_id), '''') is not null' || chr(10) ||
        '                       and si.id not in (select d.doc from public._conta_303_caja_docs(p_company) d)' || chr(10) ||
        '                       and si.issuer_tax_id in (select s2.issuer_tax_id from public._conta_303_caja_docs(p_company) d join public.supplier_invoice s2 on s2.id = d.doc where extract(year from d.dia)::int = p_year)) as sin_marca,' || chr(10) ||
        '                   (select coalesce(jsonb_agg(a.source_id::text order by a.source_id), ''[]'') from public._conta_303_caja_apuntes(p_company, make_date(p_year, 1, 1), v_hasta) a) as lista' || chr(10) ||
        '              from (select count(*) as n, coalesce(sum(a.deductible_amount), 0) as cuota from public._conta_303_caja_apuntes(p_company, v_desde, v_hasta) a) dd' || chr(10) ||
        '              cross join (select count(*) as n, coalesce(sum(a.deductible_amount), 0) as cuota, count(*) filter (where g.cobro_fecha is null) as sin_fecha,' || chr(10) ||
        '                                 count(*) filter (where g.cobro_fecha is not null and d.pagada is null) as a_medias' || chr(10) ||
        '                            from public._conta_303_caja_apuntes(p_company, v_hasta + 1, ''9999-12-31'') a join public._conta_303_caja_docs(p_company) d on d.doc = a.source_id' || chr(10) ||
        '                            left join public.conta_estimacion_grupo g on g.account_id = a.account_id and g.company_id = a.company_id and g.documento = ''recibida'' and g.documento_id = a.source_id' || chr(10) ||
        '                           where a.issue_date <= v_hasta) qq) z' || chr(10) ||
        '     where z.n74 + z.n_ded + z.n_queda + z.abonos + z.sin_marca > 0;' || chr(10) ||
        '  end if;' || chr(10) || chr(10) ||
        '  -- Lo que quedó por compensar antes: si no se sabe, se pide (no se da por 0).' || chr(10), '1']
]);

-- 4d · Lo mismo desde el libro (la pantalla y el cuadre con ERP10), y en la regularización de los trimestres presentados.
select pg_temp.caj1_cambiar('public.conta_impuesto_303_desde_libro(uuid,integer,text)', array[
  array['                     union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g) s2   -- PRO1: la [44]' || chr(10),
        '                     union all select g.caja, g.valor from public.conta_impuesto_303_prorrata(p_company, p_year, p_period) g   -- PRO1: la [44]' || chr(10) ||
        '                     union all select g.caja, g.valor from public.conta_impuesto_303_caja(p_company, p_year, p_period) g) s2   -- CAJ1' || chr(10), '1'],
  array['''no_sabe'', v_no,' || chr(10),
        '''no_sabe'', v_no,' || chr(10) ||
        '                            ''caja'', coalesce((select jsonb_object_agg(g.caja, g.valor) from public.conta_impuesto_303_caja(p_company, p_year, p_period) g), ''{}''),   -- CAJ1' || chr(10), '1']
]);
select pg_temp.caj1_cambiar('public._conta_303_libro_por_casilla(uuid,integer,text)', array[
  array['from l where cardinality(cajas) = 4  -- REQ1' || chr(10),
        'from l where cardinality(cajas) = 4  -- REQ1' || chr(10) ||
        '    union all select g.caja, g.valor from public.conta_impuesto_303_caja(p_company, p_year, p_period) g  -- CAJ1' || chr(10), '1']
]);

-- 4e · El 390: lo deducido en el año (sean de cuando sean las facturas), por tramos; y las facturas del año, a la [656] y la [657].
select pg_temp.caj1_cambiar('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['    select v as v, x.cajas from public.conta_libro_apuntes_anio(p_company, p_year) v cross join lateral public.conta_impuesto_303_cajas(v) x' || chr(10),
        '    select v as v, x.cajas from public.conta_libro_apuntes_anio(p_company, p_year) v cross join lateral public.conta_impuesto_303_cajas(v) x' || chr(10) ||
        '    union all   -- CAJ1 · las de un proveedor en criterio de caja que se deducen este año' || chr(10) ||
        '    select w, y.cajas from public._conta_303_caja_apuntes(p_company, make_date(p_year, 1, 1), make_date(p_year, 12, 31)) w cross join lateral public.conta_impuesto_303_cajas(w) y' || chr(10), '1'],
  array['        when cardinality(r3.cajas) = 0 then null' || chr(10),
        '        when (r3.v).id is null and (r3.v).deduction_reason = ''criterio_caja'' then ''caja''   -- CAJ1: informativa ([656]/[657])' || chr(10) ||
        '        when cardinality(r3.cajas) = 0 then null' || chr(10), '1']
]);
select pg_temp.caj1_cambiar('public.conta_impuesto_390_casillas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['    select ''125'', coalesce((select sum(base) from l where fam = ''vol_122''), 0) union all' || chr(10),
        '    select ''125'', coalesce((select sum(base) from l where fam = ''vol_122''), 0) union all' || chr(10) ||
        '    -- CAJ1 · Compras a un proveedor en criterio de caja, por la fecha de la factura (un tramo exento no cuenta, como en el 303).' || chr(10) ||
        '    select ''656'', coalesce((select sum(base) from l where fam = ''caja'' and (pct is distinct from 0 or cuota <> 0)), 0) union all' || chr(10) ||
        '    select ''657'', coalesce((select sum(cuota) from l where fam = ''caja''), 0) union all' || chr(10), '1']
]);
