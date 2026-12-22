-- supabase/migrations/20261219T0120_8yr03l_anu1c_347_desde_los_libros.sql
-- cambia: public.conta_347_desde_los_libros · prueba: supabase/staging/sql/20261219_anu1c_347_prueba.sql
-- cambia: public.tax_return_check · prueba: supabase/staging/sql/20261219_anu1c_347_prueba.sql
--
-- ANU1c · El 347 (autónomos y sociedades) desde los libros del año. Especificación: ANU1_especificacion.md §3.1, §3.2 y §4.
-- Regla (RD 1065/2007, art. 33.2.i y criterio AEAT): lo que lleva retención de I.R.P.F. (va al 190/180) NO va al 347, ni del
-- pagador ni del perceptor; se mira POR DOCUMENTO. Se mantiene todo lo de K11g (sin NIF, intracomunitario o de fuera de España,
-- marcados, arrendamientos y metálico).
--   1. conta_estimacion_erp10.no347 · la marca «No347» de ERP10, por si algún día la traída la trae (hoy falso en todo).
--   2. conta_libro_apuntes_347 · la fuente del 347: los apuntes del año del 303 (conta_libro_apuntes_anio, que NO cambia: el 390 la
--      usa) con total y retención rellenos en estimación, y las recibidas guardadas de estimación SIN I.V.A. que el 303 deja fuera.
--      (No hay «otros gastos» de ERP10 con NIF en Sumied: la sonda de ANU1 midió que ninguno pasa del umbral.)
--   3. conta_347_desde_los_libros · misma firma; lee la fuente nueva y añade los motivos «con_retencion» y «no347_erp10».
--   4. conta_impuesto_347_calcular · crea/rehace el borrador del 347 del año: una línea por declarado, casillas y «Lo comprobado».
-- CAMBIA en caliente solo conta_347_desde_los_libros (K11g): ninguna pantalla ni proceso la llamaba. Lo demás AÑADE.
-- Vuelta atrás: supabase/vuelta-atras/20261219T0120_8yr03l_anu1c_347_desde_los_libros.down.sql

-- ── 1 · La marca de ERP10 ───────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_erp10 add column if not exists no347 boolean not null default false;
comment on column public.conta_estimacion_erp10.no347 is 'ANU1c · «No347» de ERP10: si es verdadero, el documento no va al 347 (hoy falso en todo lo medido).';

-- ── 2 · Las claves de comprobación nuevas ─────────────────────────────────────────────────────────────────────────────────
alter table public.tax_return_check drop constraint if exists tax_return_check_check_key_check;
alter table public.tax_return_check add constraint tax_return_check_check_key_check check (check_key = any (array[
  'book_vs_303', 'ledger_477_472', 'sum_303_vs_390', 'sum_111_vs_190', 'sum_115_vs_180', 'third_parties_347', 'mail_invoices_missing',
  'out_of_period', 'file_layout', 'previous_offset', 'ledger_4751', 'payees_111', 'withholding_unclassified', 'base_200', 'payees_190_nif',
  'payees_190_province', 'payroll_190', 'payees_180_nif', 'payees_180_province', 'lease_180', 'regularization',
  'cut_390', 'missing_303_390', 'unmapped_390',
  'payees_347_nif', 'payees_347_province', 'excluded_347', 'sum_347_vs_book'   -- ANU1c
]));

-- ── 3 · La fuente del 347 ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_libro_apuntes_347(p_company uuid, p_year int)
returns setof public.vat_book_entry
language plpgsql stable security definer set search_path = public as $$
declare v_acc uuid;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, mira sus impuestos.' using errcode = '42501';
  end if;

  -- Los apuntes del año del 303, con el total (base + cuota + recargo; una autoliquidada, solo la base: el proveedor no cobra I.V.A.)
  -- y la retención del documento (la de la emitida de ERP10, la de la recibida) rellenos donde estimación los deja a NULL.
  return query
  select (jsonb_populate_record(v, jsonb_build_object(
           -- Las emitidas de ERP10 traen el país siempre «ES»: el de verdad, de las dos letras del NIF (un cliente de la UE va al 349, no al 347).
           'counterpart_country', case when v.source_type = 'conta_estimacion_emitida' and upper(left(v.counterpart_tax_id, 2)) ~ '^[A-Z]{2}$'
                                       then upper(left(v.counterpart_tax_id, 2)) else v.counterpart_country end,
           'total', coalesce(v.total, case when v.reverse_charge or v.operation_key = '09' then v.tax_base
                                           else coalesce(v.tax_base, 0) + coalesce(v.tax_amount, 0) + coalesce(v.surcharge_amount, 0) end),
           'withholding_amount', coalesce(nullif(v.withholding_amount, 0), r.retencion, 0)))).*
    from public.conta_libro_apuntes_anio(p_company, p_year) v
    left join lateral (
      select case when v.source_type = 'conta_estimacion_emitida'
                  then (select e.retencion from public.conta_estimacion_emitida e where e.id = v.source_id and e.account_id = v_acc)
                  when v.source_type = 'supplier_invoice'
                  then (select si.withholding_amount from public.supplier_invoice si where si.id = v.source_id and si.account_id = v_acc)
             end as retencion) r on true;

  if not public._conta_303_estimacion(p_company) then return; end if;

  -- Las recibidas guardadas de estimación SIN I.V.A. (exentas: el 303 las deja fuera, el 347 las cuenta). Mismo día que el 303.
  return query
  select (jsonb_populate_record(null::public.vat_book_entry, jsonb_build_object(
           'account_id', si.account_id, 'company_id', si.company_id, 'book', 'received', 'invoice_type', 'F1',
           'number', si.invoice_number, 'issue_date', si.invoice_date, 'received_date', f.dia,
           'counterpart_tax_id', si.issuer_tax_id, 'counterpart_name', si.issuer_name,
           'counterpart_country', case when upper(left(si.issuer_tax_id, 2)) ~ '^[A-Z]{2}$' then upper(left(si.issuer_tax_id, 2)) else 'ES' end,
           'operation_key', '01',
           'tax_base', s.signo * coalesce(si.tax_base_total, si.grand_total, 0), 'tax_amount', 0,
           'total', s.signo * coalesce(si.tax_base_total, si.grand_total, 0),
           'withholding_amount', s.signo * coalesce(si.withholding_amount, 0),
           'deductible_later', false, 'reverse_charge', false, 'investment_good', false,
           'source_type', 'supplier_invoice', 'source_id', si.id))).*
    from public.supplier_invoice si
    cross join lateral (select case when si.doc_kind = 'credit_note' then -1 else 1 end as signo) s
    cross join lateral (select case
             when exists (select 1 from public.conta_estimacion_erp10 x where x.account_id = si.account_id and x.company_id = si.company_id
                                                                          and x.tipo = 'recibida' and x.documento_id = si.id)
             then si.invoice_date
             else coalesce((select (l.llegada_en at time zone 'Europe/Madrid')::date from public.conta_estimacion_llegada l
                             where l.account_id = si.account_id and l.documento_id = si.id), si.invoice_date) end as dia) f
   where si.account_id = v_acc and si.company_id = p_company
     and si.discarded_at is null and si.status not in ('anulada', 'descartada')
     and coalesce(si.tax_total, 0) = 0
     and exists (select 1 from public.conta_estimacion_grupo g where g.account_id = si.account_id and g.company_id = si.company_id
                                                                 and g.documento = 'recibida' and g.documento_id = si.id)
     and not exists (select 1 from public.vat_book_entry v where v.account_id = si.account_id and v.source_type = 'supplier_invoice'
                                                            and v.source_id = si.id and v.voided_at is null)
     and extract(year from f.dia) = p_year
   order by si.id;
end $$;
revoke all on function public.conta_libro_apuntes_347(uuid, integer) from public, anon;
grant execute on function public.conta_libro_apuntes_347(uuid, integer) to authenticated;
comment on function public.conta_libro_apuntes_347(uuid, integer) is
  'ANU1c · Los apuntes del año para el 347: los del 303 (conta_libro_apuntes_anio) con total y retención rellenos, y las recibidas de estimación sin I.V.A. que el 303 deja fuera.';

-- ── 4 · El 347 desde los libros (K11g, misma firma) ───────────────────────────────────────────────────────────────────────
-- Los apuntes del 347, cada uno con su clave (A compras, B ventas), su día, su NIF y, si lo salta, el motivo (en este orden).
create or replace function public._conta_347_clasificados(p_company uuid, p_year int)
returns table (account_id uuid, company_id uuid, book text, clave text, dia date, nif text, nombre text, total numeric,
               source_type text, source_id uuid, fuera text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  select l.account_id, l.company_id, l.book, l.clave, l.dia, l.nif, l.counterpart_name, l.total, l.source_type, l.source_id, l.fuera from (
    select v.*,
           case when v.book = 'issued' then 'B' else 'A' end as clave,
           -- El mismo día que el 303 (conta_impuesto_303_apuntes): las emitidas, por la operación; las recibidas, por el periodo en que
           -- se dedujeron si lo tienen (0290: «deducida en»), y si no, por la llegada.
           case when v.book = 'issued' then coalesce(v.operation_date, v.issue_date)
                when v.deduction_period is not null and v.deduction_year is not null
                  then make_date(v.deduction_year, case when v.deduction_period ~ 'T$' then (left(v.deduction_period, 1)::int - 1) * 3 + 1
                                                         else v.deduction_period::int end, 1)
                else coalesce(v.received_date, v.issue_date) end as dia,
           upper(nullif(btrim(coalesce(v.counterpart_tax_id, '')), '')) as nif,
           case
             when nullif(btrim(coalesce(v.counterpart_tax_id, '')), '') is null then 'sin_nif'
             when v.operation_key = '09' or coalesce(v.counterpart_country, 'ES') <> 'ES' then 'fuera_de_espana'
             when v.book in ('received', 'investment') and exists (
                    select 1 from public.supplier_invoice si
                     where v.source_type = 'supplier_invoice' and si.id = v.source_id and si.account_id = v.account_id and si.exclude_from_347) then 'marcada'
             when v.book = 'issued' and v.party_id is not null and exists (
                    select 1 from public.customer_fiscal cf where cf.party_id = v.party_id and cf.account_id = v.account_id and cf.exclude_347) then 'cliente_marcado'
             when exists (select 1 from public.conta_estimacion_erp10 x
                           where x.account_id = v.account_id and x.company_id = v.company_id and x.documento_id = v.source_id and x.no347) then 'no347_erp10'
             -- ANU1c · art. 33.2.i + criterio AEAT: lo que lleva retención va al 190/180, no al 347 (por documento).
             when coalesce(v.withholding_amount, 0) <> 0 then 'con_retencion'
             end as fuera
      from public.conta_libro_apuntes_347(p_company, p_year) v
     where v.voided_at is null and v.book in ('issued', 'received', 'investment')) l;
end $$;
revoke all on function public._conta_347_clasificados(uuid, integer) from public, anon, authenticated;

select public._respaldar_funcion('public.conta_347_desde_los_libros(uuid,integer)', '20261219T0120_8yr03l_anu1c_347_desde_los_libros');
create or replace function public.conta_347_desde_los_libros(p_company uuid, p_anio integer)
returns jsonb language plpgsql stable security definer set search_path = public as $function$
declare v_acc uuid; v_r jsonb; v_fuera jsonb; v_arr jsonb; v_met jsonb; v_ret jsonb;
begin
  select account_id into v_acc from public.company where id = p_company;
  if v_acc is null or not (coalesce(auth.role(), '') = 'service_role' or public.belongs_to_account(v_acc)) then
    raise exception 'Esa empresa no está.' using errcode = 'P0002';
  end if;
  if p_anio is null or p_anio < 2000 or p_anio > extract(year from now())::int + 1 then
    raise exception 'El ejercicio «%» no es un año que se pueda mirar.', p_anio using errcode = '22023';
  end if;

  with a as (
    select * from public._conta_347_clasificados(p_company, p_anio) where extract(year from dia) = p_anio
  ), t as (
    select clave, nif, max(nombre) as nombre, count(*) as facturas, round(sum(total), 2) as total,
           round(coalesce(sum(total) filter (where extract(quarter from dia) = 1), 0), 2) as t1,
           round(coalesce(sum(total) filter (where extract(quarter from dia) = 2), 0), 2) as t2,
           round(coalesce(sum(total) filter (where extract(quarter from dia) = 3), 0), 2) as t3,
           round(coalesce(sum(total) filter (where extract(quarter from dia) = 4), 0), 2) as t4
      from a where fuera is null group by clave, nif
  ), rt as (
    select clave, nif, max(nombre) as nombre, count(*) as facturas, round(sum(total), 2) as total
      from a where fuera = 'con_retencion' group by clave, nif
  )
  select (select coalesce(jsonb_agg(jsonb_build_object('clave', clave, 'nif', nif, 'nombre', nombre, 'facturas', facturas, 'total', total,
                                                       't1', t1, 't2', t2, 't3', t3, 't4', t4) order by clave, total desc, nif), '[]')
            from t where abs(total) > 3005.06),
         (select coalesce(jsonb_object_agg(fuera, n), '{}') from (select fuera, count(*) n from a where fuera is not null group by fuera) q),
         (select coalesce(jsonb_agg(jsonb_build_object('clave', clave, 'nif', nif, 'nombre', nombre, 'facturas', facturas, 'total', total,
                                                       'motivo', 'con_retencion') order by clave, total desc, nif), '[]') from rt)
    into v_r, v_fuera, v_ret;

  -- Arrendamientos de local (art. 34.1.d): cada contrato, con lo facturado por su arrendador en el año. Lo que lleva retención, fuera.
  select coalesce(jsonb_agg(jsonb_build_object('contrato', cl.id, 'arrendador', s.name, 'nif', upper(s.tax_id), 'referencia_catastral', cl.cadastral_ref,
                                               'situacion', cl.situation, 'total', coalesce(x.total, 0))
                            order by s.name, cl.id), '[]')
    into v_arr
    from public.company_lease cl
    join public.supplier s on s.id = cl.supplier_id and s.account_id = cl.account_id
    left join lateral (
      select round(sum(v.total), 2) as total
        from public._conta_347_clasificados(p_company, p_anio) v join public.supplier_invoice si on si.id = v.source_id and si.account_id = v.account_id
       where v.account_id = cl.account_id and v.company_id = cl.company_id and v.source_type = 'supplier_invoice'
         and v.book in ('received', 'investment') and si.supplier_id = cl.supplier_id and v.fuera is null
         and extract(year from v.dia) = p_anio) x on true
   where cl.account_id = v_acc and cl.company_id = p_company;

  -- Metálico (art. 34.1.h): por cliente, lo que entra en caja contra su cuenta, si pasa de 6.000 € en el año.
  with e as (
    select l.entry_id, sum(l.debit - l.credit) as caja
      from public.journal_ledger l
     where l.account_id = v_acc and l.company_id = p_company and l.status = 'validado' and l.template_code like '570%'
       and extract(year from l.entry_date) = p_anio
     group by l.entry_id having sum(l.debit - l.credit) > 0
  ), c as (
    select e.entry_id, e.caja, l.party_id, l.company_account_id, l.account_name, sum(l.credit - l.debit) over (partition by e.entry_id) as clientes,
           l.credit - l.debit as cliente
      from e join public.journal_ledger l on l.entry_id = e.entry_id and l.template_code like '43%' and l.credit > 0
  ), m as (
    select coalesce(c.party_id::text, c.company_account_id::text) as quien, max(c.party_id::text) as party, max(c.account_name) as cuenta,
           round(sum(least(c.cliente, c.caja * c.cliente / nullif(c.clientes, 0))), 2) as total
      from c group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('cliente', coalesce(p.name, m.cuenta), 'nif', upper(p.tax_id), 'total', m.total) order by m.total desc), '[]')
    into v_met
    from m left join public.party p on p.id = m.party::uuid and p.account_id = v_acc
   where m.total > 6000;

  return jsonb_build_object('empresa', p_company, 'anio', p_anio, 'limite', 3005.06, 'terceros', v_r, 'fuera', v_fuera,
                            'retenidos', v_ret, 'arrendamientos', v_arr, 'metalico', v_met);
end $function$;
comment on function public.conta_347_desde_los_libros(uuid, integer) is
  'K11g + ANU1c · El 347 del año desde los libros (conta_libro_apuntes_347): por tercero (NIF) y clave (A compras, B ventas), el total con IVA y por trimestres, de más de 3.005,06 €. Fuera: sin NIF, intracomunitarias o de fuera de España, lo marcado, la marca No347 de ERP10 y lo que lleva retención (por documento, art. 33.2.i). «fuera»: cuántos apuntes salta y por qué; «retenidos»: los terceros que quedan fuera por la retención, con su total. «arrendamientos» y «metalico» como en K11g.';
revoke all on function public.conta_347_desde_los_libros(uuid, integer) from public, anon;
grant execute on function public.conta_347_desde_los_libros(uuid, integer) to authenticated, service_role;

-- ── 5 · El cálculo: el borrador del 347 ───────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_impuesto_347_calcular(p_company uuid, p_year int)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c public.company; o public.tax_obligation; r public.tax_return; v_plazo record; v_quien text := public.conta_impuesto_quien();
  v_347 jsonb; v_lineas jsonb; v_n int; v_total numeric; v_box jsonb; v_det jsonb; v_ret jsonb; v_ret_n int; v_ret_total numeric; v_dif int; v_libro numeric; v_fuera_total numeric; v_bajo numeric;
  e text := 'FM999G999G990D00';
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if auth.uid() is not null and not public.conta_impuesto_puede_gestionar(p_company) then
    raise exception 'Solo un administrador o un encargado de la empresa, o su asesoría con su consentimiento, calcula sus impuestos.' using errcode = '42501';
  end if;
  if p_year is null or p_year < 2000 or p_year > extract(year from now())::int + 1 then
    raise exception 'El ejercicio «%» no es un año que se pueda mirar.', p_year using errcode = '22023';
  end if;
  select * into o from public.tax_obligation where company_id = p_company and form_code = '347' and valid_to is null and active;
  if o.id is null then raise exception 'Esta empresa no presenta el 347 (no está en sus modelos).' using errcode = 'P0002'; end if;

  select * into r from public.tax_return where company_id = p_company and form_code = '347' and fiscal_year = p_year and period = '0A' and sequence = 1 for update;
  if r.id is not null and r.status not in ('pending', 'draft', 'reviewed') then
    raise exception 'El 347 de % ya está «%»: no se recalcula.', p_year, public.conta_impuesto_estado_texto(r.status) using errcode = '22023';
  end if;
  if r.id is null then
    select * into v_plazo from public.conta_impuesto_plazo_si_hay('347', o.cadence, p_year, '0A');
    insert into public.tax_return (account_id, company_id, obligation_id, form_code, fiscal_year, cadence, period, due_date,
                                   due_date_direct_debit, due_provisional, alert_on, status)
    values (c.account_id, p_company, o.id, '347', p_year, o.cadence, '0A',
            coalesce(v_plazo.presentacion, (make_date(p_year + 1, 3, 1) - 1)), null,
            coalesce(v_plazo.provisional, 'sin festivos cargados: último día de febrero'), coalesce(v_plazo.presentacion, (make_date(p_year + 1, 3, 1) - 1)), 'draft')
    returning * into r;
  elsif r.status <> 'draft' then
    update public.tax_return set status = 'draft' where id = r.id returning * into r;
  end if;

  v_347 := public.conta_347_desde_los_libros(p_company, p_year);

  -- Un declarado por tercero y clave, con su ficha (provincia por el código postal español) y lo suyo (arrendamiento, metálico).
  select coalesce(jsonb_agg(jsonb_build_object(
           'origen', 'libros', 'clave', t->>'clave', 'nif', t->>'nif', 'nombre', coalesce(f.nombre, t->>'nombre'), 'provincia', f.provincia,
           'nif_valido', public._verifactu_nif_es_valido(t->>'nif'),
           'importe', (t->>'total')::numeric, 'facturas', (t->>'facturas')::int,
           't1', (t->>'t1')::numeric, 't2', (t->>'t2')::numeric, 't3', (t->>'t3')::numeric, 't4', (t->>'t4')::numeric,
           'arrendamientos', coalesce((select jsonb_agg(a) from jsonb_array_elements(v_347->'arrendamientos') a where upper(a->>'nif') = t->>'nif' and t->>'clave' = 'A'), '[]'),
           'metalico', (select (m->>'total')::numeric from jsonb_array_elements(v_347->'metalico') m where upper(m->>'nif') = t->>'nif' and t->>'clave' = 'B' limit 1))
         order by t->>'clave', (t->>'total')::numeric desc, t->>'nif'), '[]')
    into v_lineas
    from jsonb_array_elements(v_347->'terceros') t
    left join lateral (
      select coalesce(nullif(s.legal_name, ''), nullif(s.name, ''), nullif(p.name, ''), t->>'nombre') as nombre,
             case when coalesce(nullif(upper(coalesce(s.country_code, cf.country_code)), ''), 'ES') = 'ES'
                   and regexp_replace(coalesce(s.fiscal_postal_code, cf.fiscal_postal_code, ''), '\D', '', 'g') ~ '^(0[1-9]|[1-4][0-9]|5[0-2])\d{3}$'
                  then left(regexp_replace(coalesce(s.fiscal_postal_code, cf.fiscal_postal_code), '\D', '', 'g'), 2) end as provincia
        from (select 1) x
        left join lateral (select s1.* from public.supplier s1 where t->>'clave' = 'A' and s1.account_id = c.account_id and upper(s1.tax_id) = t->>'nif'
                            order by s1.is_active desc, s1.created_at limit 1) s on true
        left join lateral (select p1.* from public.party p1 where t->>'clave' = 'B' and p1.account_id = c.account_id and upper(p1.tax_id) = t->>'nif'
                            order by p1.created_at limit 1) p on true
        left join public.customer_fiscal cf on cf.party_id = p.id and cf.account_id = c.account_id) f on true;

  delete from public.tax_return_line where tax_return_id = r.id;
  insert into public.tax_return_line (tax_return_id, account_id, company_id, boxes, frozen)
  select r.id, c.account_id, p_company, array['01', '02'], l from jsonb_array_elements(v_lineas) l;

  select count(*), coalesce(sum((l->>'importe')::numeric), 0) into v_n, v_total from jsonb_array_elements(v_lineas) l;
  delete from public.tax_return_box where tax_return_id = r.id and origin = 'calculated';
  insert into public.tax_return_box (tax_return_id, account_id, company_id, box, value, source)
  values (r.id, c.account_id, p_company, '01', v_n, jsonb_build_object('de', 'los terceros con más de 3.005,06 € en el año, por clave')),
         (r.id, c.account_id, p_company, '02', round(v_total, 2), jsonb_build_object('de', 'la suma de lo declarado, con I.V.A.'))
  on conflict (tax_return_id, box) do nothing;

  update public.tax_return set result_kind = case when v_n = 0 then 'no_activity' else 'zero' end, amount = 0,
         calculated_at = now(), updated_at = now() where id = r.id;

  -- ── Lo comprobado (se rehace entero) ──
  delete from public.tax_return_check where tax_return_id = r.id;

  -- a) NIF que no vale.
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_lineas) l where not coalesce((l->>'nif_valido')::boolean, false);
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'payees_347_nif', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Cada declarado tiene un NIF que vale.'
               when v_n = 1 then '1 declarado con un NIF que no vale: ' || coalesce((select l->>'nombre' from jsonb_array_elements(v_det) l limit 1), 'uno sin ficha') || '. Corrígelo en su ficha.'
               else v_n || ' declarados con un NIF que no vale. Corrígelo en su ficha.' end,
          jsonb_build_object('terceros', v_det));

  -- b) Declarado sin provincia (el registro la pide).
  select coalesce(jsonb_agg(l), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_lineas) l where coalesce(l->>'provincia', '') = '';
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'payees_347_province', case when v_n > 0 then 'error' else 'ok' end,
          case when v_n = 0 then 'Cada declarado tiene su provincia.'
               when v_n = 1 then '1 declarado sin provincia (sin código postal español en su ficha): ' || coalesce((select l->>'nombre' from jsonb_array_elements(v_det) l limit 1), 'uno sin ficha') || '.'
               else v_n || ' declarados sin provincia (sin código postal español en su ficha).' end,
          jsonb_build_object('terceros', v_det));

  -- c) Lo que queda fuera por llevar retención (informativo: no es un fallo, es la regla del art. 33.2.i).
  v_ret := v_347->'retenidos';
  select count(*), coalesce(sum((x->>'total')::numeric), 0) into v_ret_n, v_ret_total from jsonb_array_elements(v_ret) x;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'excluded_347', 'ok',
          case when v_ret_n = 0 then 'Ningún tercero queda fuera por llevar retención.'
               else 'Fuera por retención (van al 190/180, no al 347): ' || v_ret_n || case when v_ret_n = 1 then ' tercero, ' else ' terceros, ' end ||
                    translate(to_char(v_ret_total, e), ',.', '.,') || ' €.' end,
          jsonb_build_object('retenidos', v_ret, 'fuera', v_347->'fuera'));

  -- d) Metálico de un cliente que no sale declarado por importe: se avisa.
  select coalesce(jsonb_agg(m), '[]'), count(*) into v_det, v_n from jsonb_array_elements(v_347->'metalico') m
   where not exists (select 1 from jsonb_array_elements(v_lineas) l where l->>'clave' = 'B' and l->>'nif' = upper(m->>'nif'));
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'third_parties_347', case when v_n > 0 then 'warning' else 'ok' end,
          case when v_n = 0 then 'Todo el metálico de más de 6.000 € es de un cliente declarado.'
               else v_n || ' cliente(s) con más de 6.000 € cobrados en metálico que no están en la lista de declarados: míralos antes de presentar.' end,
          jsonb_build_object('metalico', v_det));

  -- e) Lo declarado + lo que queda bajo el umbral + lo que queda fuera = el total del libro del año; y los trimestres suman el año.
  select count(*) into v_dif from jsonb_array_elements(v_lineas) l
   where abs((l->>'t1')::numeric + (l->>'t2')::numeric + (l->>'t3')::numeric + (l->>'t4')::numeric - (l->>'importe')::numeric) >= 0.005;
  select coalesce(sum(k.total), 0), coalesce(sum(k.total) filter (where k.fuera is not null), 0) into v_libro, v_fuera_total
    from public._conta_347_clasificados(p_company, p_year) k where extract(year from k.dia) = p_year;
  select coalesce(sum(g.t) filter (where abs(g.t) <= 3005.06), 0) into v_bajo
    from (select sum(k.total) as t from public._conta_347_clasificados(p_company, p_year) k
           where extract(year from k.dia) = p_year and k.fuera is null group by k.clave, k.nif) g;
  insert into public.tax_return_check (tax_return_id, account_id, company_id, check_key, result, title, detail)
  values (r.id, c.account_id, p_company, 'sum_347_vs_book',
          case when v_dif > 0 or abs(v_libro - (v_total + v_bajo + v_fuera_total)) >= 0.005 then 'error' else 'ok' end,
          case when v_dif > 0 then v_dif || ' declarados no suman en sus trimestres lo que dicen en el año.'
               when abs(v_libro - (v_total + v_bajo + v_fuera_total)) >= 0.005
               then 'No cuadra con el libro: ' || translate(to_char(v_libro, e), ',.', '.,') || ' € en el libro y ' ||
                    translate(to_char(v_total + v_bajo + v_fuera_total, e), ',.', '.,') || ' € entre declarados, bajo el umbral y fuera.'
               else 'Cuadra con el libro del año: ' || translate(to_char(v_total, e), ',.', '.,') || ' € declarados + ' || translate(to_char(v_bajo, e), ',.', '.,') ||
                    ' € bajo el umbral + ' || translate(to_char(v_fuera_total, e), ',.', '.,') || ' € fuera = ' || translate(to_char(v_libro, e), ',.', '.,') || ' €.' end,
          jsonb_build_object('libro', v_libro, 'declarado', v_total, 'bajo_umbral', v_bajo, 'fuera', v_fuera_total));

  insert into public.tax_return_event (tax_return_id, account_id, company_id, by_user, by_name, kind, message, detail)
  values (r.id, c.account_id, p_company, auth.uid(), v_quien, 'calculation',
          v_quien || ' calculó el 347 de ' || p_year || ' desde los libros: ' || jsonb_array_length(v_lineas) || ' declarados.',
          jsonb_build_object('fuera', v_347->'fuera'));

  select jsonb_object_agg(box, value) into v_box from public.tax_return_box where tax_return_id = r.id and value is not null;
  return jsonb_build_object('declaracion', r.id, 'modelo', '347', 'ejercicio', p_year, 'declarados', jsonb_array_length(v_lineas),
                            'casillas', coalesce(v_box, '{}'), 'fuera_por_retencion', v_ret_n,
                            'errores', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'error'),
                            'avisos', (select count(*) from public.tax_return_check where tax_return_id = r.id and result = 'warning'),
                            'quien', v_quien);
end $$;
revoke all on function public.conta_impuesto_347_calcular(uuid, integer) from public, anon;
grant execute on function public.conta_impuesto_347_calcular(uuid, integer) to authenticated;
comment on function public.conta_impuesto_347_calcular(uuid, integer) is
  'ANU1c · Crea o recalcula el borrador del 347 del año desde conta_347_desde_los_libros: un declarado por tercero y clave, con su ficha, casillas [01] (declarados) y [02] (importe) y lo comprobado (NIF, provincia, lo que queda fuera por retención, metálico, suma). Informativo: resultado cero. Uno presentado no se recalcula.';

do $$ begin
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in
        ('conta_libro_apuntes_347', '_conta_347_clasificados', 'conta_347_desde_los_libros', 'conta_impuesto_347_calcular')) <> 4 then
    raise exception 'ANU1c: no están las cuatro funciones, o hay una sobrecarga.';
  end if;
end $$;
