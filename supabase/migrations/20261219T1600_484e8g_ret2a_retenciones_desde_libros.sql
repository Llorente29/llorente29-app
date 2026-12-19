-- supabase/migrations/20261219T1600_484e8g_ret2a_retenciones_desde_libros.sql
-- cambia: public.conta_impuesto_retenciones_diario(uuid,integer,text) · prueba: supabase/staging/sql/20261219_ret2a_retenciones_desde_libros_prueba.sql
--
-- RET2a (19/12) · EL 111 Y EL 115 DE UN AUTÓNOMO EN ESTIMACIÓN, DESDE SUS LIBROS (como ERP10).
-- Un autónomo en estimación (company_tax_profile.tax_regime directa_* u objetiva) no tiene diario: su 111 y su 115 salían
-- siempre vacíos aunque pagara a profesionales o un alquiler con retención. ERP10 los saca de sus libros; Sumied, igual.
--
--   conta_impuesto_retenciones_libro(empresa, ejercicio, periodo)                 [NUEVA, solo lee]
--     La misma forma que conta_impuesto_retenciones_diario (asientos → documentos, sumas, lineas_640, cuenta_621, cuentas_4751)
--     más 'origen' = 'libros':
--       · las recibidas GUARDADAS en los libros (conta_estimacion_grupo; una propuesta sin guardar no entra, como en el 130 y el
--         303), con retención, en su trimestre por la misma fecha que el 303 (conta_impuesto_303_apuntes): la de la factura si
--         vino de ERP10, la de llegada si no. Un abono resta;
--       · su modelo, por el tipo de retención (withholding_rate.filed_in): 115 → el 115; 111 → profesionales ([07]–[09]), salvo
--         «trabajo» y «administradores» (nóminas, como en el diario); otro (123) → otro modelo; sin tipo → sin modelo (error);
--       · la base: la de la factura (withholding_base) o, si falta (las traídas de ERP10), lo retenido ÷ su % (la de ERP10);
--       · el perceptor: el NIF del proveedor (_conta_nif_clave);
--       · las nóminas: el libro de personal (conta_estimacion_personal) del periodo: [02] base_irpf, [03] cuota_irpf y los
--         perceptores = el mayor número de trabajadores de un mes del periodo.
--   conta_impuesto_retenciones_diario (misma firma y contrato): si la empresa lleva libros de estimación, devuelve lo de
--     arriba. Así el cálculo del 111 y el 115, su pantalla y sus cuadres leen lo mismo. Las demás empresas, igual que antes.
--
-- Nada del camino del pedido: lo llaman solo las pantallas de Impuestos.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1600_484e8g_ret2a_retenciones_desde_libros.down.sql

-- 1 · Lo de los libros ────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.conta_impuesto_retenciones_libro(p_company uuid, p_year integer, p_period text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  c public.company; v_desde date; v_hasta date; v_docs jsonb; v_sumas jsonb; v_per jsonb; v_trab int;
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.conta_impuesto_puede_ver(p_company) then
    raise exception 'No puedes ver los impuestos de esta empresa.' using errcode = '42501';
  end if;
  select * into v_desde, v_hasta from public.conta_impuesto_periodo_fechas(p_year, p_period);

  with r as (
    select si.id, f.dia, si.invoice_number, si.issuer_name, s.signo,
           s.signo * abs(si.withholding_amount) as retenido,
           s.signo * abs(coalesce(si.withholding_base,
                                  case when wr.rate > 0 then round(si.withholding_amount * 100 / wr.rate, 2) end)) as base,
           wr.code as tipo_retencion,
           case when wr.id is null then 'sin_modelo'
                when wr.filed_in = '115' then '115'
                when wr.filed_in = '111' and wr.code in ('trabajo', 'administradores') then '111_nomina'
                when wr.filed_in = '111' then '111_profesional'
                else 'otro_modelo' end as tipo,
           nullif(public._conta_nif_clave(si.issuer_tax_id), '') as nif
      from public.supplier_invoice si
      left join public.withholding_rate wr on wr.id = si.withholding_rate_id
      cross join lateral (select case when si.doc_kind = 'credit_note' then -1 else 1 end as signo) s
      cross join lateral (select case
               when exists (select 1 from public.conta_estimacion_erp10 x where x.account_id = si.account_id and x.company_id = si.company_id
                                                                            and x.tipo = 'recibida' and x.documento_id = si.id)
               then si.invoice_date
               else coalesce((select (l.llegada_en at time zone 'Europe/Madrid')::date from public.conta_estimacion_llegada l
                               where l.account_id = si.account_id and l.documento_id = si.id), si.invoice_date) end as dia) f
     where si.account_id = c.account_id and si.company_id = p_company
       and si.discarded_at is null and si.status not in ('anulada', 'descartada')
       and coalesce(si.withholding_amount, 0) <> 0
       and exists (select 1 from public.conta_estimacion_grupo g where g.account_id = si.account_id and g.company_id = si.company_id
                                                                   and g.documento = 'recibida' and g.documento_id = si.id)
       and f.dia between v_desde and v_hasta
  ), p as (
    select pe.id, make_date(pe.ejercicio, pe.mes, 1) as dia, pe.mes, coalesce(pe.trabajadores, 0) as trabajadores,
           coalesce(pe.base_irpf, 0) as base, coalesce(pe.cuota_irpf, 0) as retenido
      from public.conta_estimacion_personal pe
     where pe.account_id = c.account_id and pe.company_id = p_company
       and make_date(pe.ejercicio, pe.mes, 1) between v_desde and v_hasta
       and (coalesce(pe.cuota_irpf, 0) <> 0 or coalesce(pe.base_irpf, 0) <> 0)
  ), m as (
    select r.id, r.dia, 'recibida' as documento, r.invoice_number as numero, r.issuer_name as concepto, r.tipo,
           r.retenido, r.base, r.tipo_retencion, r.nif as perceptor, r.issuer_name as perceptor_nombre
      from r
    union all
    select p.id, p.dia, 'personal', null, 'Libro de personal · ' || to_char(p.dia, 'MM/YYYY') || ' · ' || p.trabajadores || ' trabajadores',
           '111_nomina', p.retenido, p.base, 'trabajo', null, null
      from p
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'asiento', m.id, 'documento', m.documento, 'fecha', m.dia, 'serie', null, 'numero', null, 'factura', m.numero,
           'concepto', m.concepto, 'estado', 'libro', 'tipo', m.tipo, 'retenido', round(m.retenido, 2), 'base', round(m.base, 2),
           'tipo_retencion', m.tipo_retencion,
           'perceptor', case when m.tipo in ('115', '111_profesional') then m.perceptor end,
           'perceptor_nombre', case when m.tipo in ('115', '111_profesional') then m.perceptor_nombre end,
           'cuentas_4751', null) order by m.dia, m.documento, m.numero), '[]'),
         jsonb_build_object(
           '115', jsonb_build_object('asientos', count(*) filter (where m.tipo = '115'),
                                     'base', round(coalesce(sum(m.base) filter (where m.tipo = '115'), 0), 2),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = '115'), 0), 2)),
           '111_nomina', jsonb_build_object('asientos', count(*) filter (where m.tipo = '111_nomina'),
                                     'base', round(coalesce(sum(m.base) filter (where m.tipo = '111_nomina'), 0), 2),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = '111_nomina'), 0), 2)),
           '111_profesional', jsonb_build_object('asientos', count(*) filter (where m.tipo = '111_profesional'),
                                     'base', round(coalesce(sum(m.base) filter (where m.tipo = '111_profesional'), 0), 2),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = '111_profesional'), 0), 2)),
           'sin_modelo', jsonb_build_object('asientos', count(*) filter (where m.tipo = 'sin_modelo'),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = 'sin_modelo'), 0), 2)),
           'otro_modelo', jsonb_build_object('asientos', count(*) filter (where m.tipo = 'otro_modelo'),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = 'otro_modelo'), 0), 2)),
           'pagos', 0, 'aperturas', 0)
    into v_docs, v_sumas
    from m;

  -- Los perceptores distintos con algo retenido (un abono lo deja a cero); en las nóminas, los trabajadores del libro de personal.
  select coalesce(max(trabajadores), 0) into v_trab from (
    select pe.mes, sum(coalesce(pe.trabajadores, 0)) as trabajadores
      from public.conta_estimacion_personal pe
     where pe.account_id = c.account_id and pe.company_id = p_company
       and make_date(pe.ejercicio, pe.mes, 1) between v_desde and v_hasta
       and (coalesce(pe.cuota_irpf, 0) <> 0 or coalesce(pe.base_irpf, 0) <> 0)
     group by pe.mes) t;
  v_sumas := jsonb_set(jsonb_set(jsonb_set(v_sumas, '{115,perceptores}', to_jsonb((
      select count(*) from (select a->>'perceptor' from jsonb_array_elements(v_docs) a where a->>'tipo' = '115' and a->>'perceptor' is not null
                             group by 1 having abs(sum((a->>'retenido')::numeric)) >= 0.005) s))),
    '{111_profesional,perceptores}', to_jsonb((
      select count(*) from (select a->>'perceptor' from jsonb_array_elements(v_docs) a where a->>'tipo' = '111_profesional' and a->>'perceptor' is not null
                             group by 1 having abs(sum((a->>'retenido')::numeric)) >= 0.005) s))),
    '{111_nomina,perceptores}', to_jsonb(v_trab));

  -- En los libros no hay 621 ni 4751: la «621» es la base de los alquileres con retención (para que el cuadre no avise de
  -- alquileres sin retención que aquí no se ven) y la 4751 queda vacía.
  return jsonb_build_object('desde', v_desde, 'hasta', v_hasta, 'origen', 'libros', 'asientos', v_docs, 'sumas', v_sumas,
                            'lineas_640', '[]'::jsonb, 'cuenta_621', (v_sumas#>>'{115,base}')::numeric, 'cuentas_4751', '[]'::jsonb);
end $$;
comment on function public.conta_impuesto_retenciones_libro(uuid, integer, text) is
  'RET2a. Las retenciones de un periodo de un autónomo en estimación, desde sus libros (recibidas guardadas con retención y libro de personal), con la forma de conta_impuesto_retenciones_diario. Solo lee.';
revoke all on function public.conta_impuesto_retenciones_libro(uuid, integer, text) from public, anon;
grant execute on function public.conta_impuesto_retenciones_libro(uuid, integer, text) to authenticated, service_role;

-- 2 · El lector de siempre, que manda a los libros a quien los lleva ──────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_impuesto_retenciones_diario(uuid,integer,text)', '20261219T1600_484e8g_ret2a_retenciones_desde_libros');

CREATE OR REPLACE FUNCTION public.conta_impuesto_retenciones_diario(p_company uuid, p_year integer, p_period text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.company; v_desde date; v_hasta date; v_asientos jsonb; v_sumas jsonb; v_640 jsonb; v_621 numeric; v_4751 jsonb;
begin
  select * into c from public.company where id = p_company;
  if c.id is null then raise exception 'Esa empresa no está.' using errcode = 'P0002'; end if;
  if not public.conta_impuesto_puede_ver(p_company) then
    raise exception 'No puedes ver los impuestos de esta empresa.' using errcode = '42501';
  end if;
  -- RET2a · Un autónomo en estimación no tiene diario: sus retenciones salen de sus libros.
  if public._conta_303_estimacion(p_company) then
    return public.conta_impuesto_retenciones_libro(p_company, p_year, p_period);
  end if;
  select * into v_desde, v_hasta from public.conta_impuesto_periodo_fechas(p_year, p_period);

  with e as (
    select je.id, je.entry_date, je.series, je.number, je.concept, je.status, je.source_type, je.reverses_entry_id
      from public.journal_entry je
     where je.account_id = c.account_id and je.company_id = p_company and je.status in ('validado', 'anulado')
       and je.entry_date between v_desde and v_hasta
       and exists (select 1 from public.journal_line l join public.company_account ca on ca.id = l.company_account_id
                    where l.entry_id = je.id and ca.code like '4751%')
  ), x as (
    select e.id, e.entry_date, e.series, e.number, e.concept, e.status, e.source_type, e.reverses_entry_id,
           coalesce(sum(l.credit - l.debit) filter (where ca.code like '4751%'), 0) as retenido,
           bool_or(ca.code ~ '^(10|11|12)') as mueve_grupo_1,
           bool_or(ca.code like '57%') as tesoreria,
           -- S01d: todas sus líneas de la 4751 dicen modelo y periodo y no llevan tipo: es un pago, una compensación o una devolución.
           coalesce(bool_and(l.withholding_rate_id is null and l.withholding_model is not null and l.withholding_period is not null)
                    filter (where ca.code like '4751%'), false) as pago_marcado,
           coalesce(sum(l.debit - l.credit) filter (where ca.code like '621%'), 0) as b621,
           coalesce(sum(l.debit - l.credit) filter (where ca.code like '640%'), 0) as b640,
           coalesce(sum(l.debit - l.credit) filter (where ca.code ~ '^(6|2)' and ca.code !~ '^(621|64)'), 0) as bgasto,
           max(l.withholding_model) filter (where ca.code like '4751%') as modelo_linea,
           max(wr.code) filter (where ca.code like '4751%') as tipo_linea,
           -- La base de la línea de la 4751 (Sumied la exige al validar): manda si la llevan todas.
           case when bool_and(l.withholding_base is not null) filter (where ca.code like '4751%')
                then sum(l.withholding_base) filter (where ca.code like '4751%') end as base_linea,
           string_agg(distinct ca.code, ' ') filter (where ca.code like '4751%') as cuentas_4751,
           -- El perceptor: el tercero de la línea de la 4751 o, si no, la subcuenta del proveedor (40 o 41).
           coalesce(max(l.party_id::text) filter (where ca.code like '4751%'),
                    max(ca.id::text) filter (where ca.code ~ '^(40|41)')) as perceptor,
           max(ca.code || ' · ' || ca.name) filter (where ca.code ~ '^(40|41)') as perceptor_nombre
      from e
      join public.journal_line l on l.entry_id = e.id
      join public.company_account ca on ca.id = l.company_account_id
      left join public.withholding_rate wr on wr.id = l.withholding_rate_id
     group by e.id, e.entry_date, e.series, e.number, e.concept, e.status, e.source_type, e.reverses_entry_id
  ), m0 as (
    select x.*,
           case when x.source_type in ('opening', 'closing') or x.mueve_grupo_1 then 'apertura'
                when x.pago_marcado then 'pago'
                when x.retenido < 0 and x.reverses_entry_id is null and x.tesoreria then 'pago'
                when x.modelo_linea is not null and x.modelo_linea not in ('111', '115') then 'otro_modelo'
                when x.modelo_linea = '115' or (x.modelo_linea is null and x.b621 <> 0) then '115'
                when x.modelo_linea = '111' and x.tipo_linea = 'administradores' then '111_nomina'
                when x.modelo_linea = '111' then '111_profesional'
                when x.b640 <> 0 then '111_nomina'
                when x.bgasto <> 0 then '111_profesional'
                else 'sin_modelo' end as tipo
      from x
  ), m as (
    -- La base: la de la línea de la 4751 si la lleva (con el signo de lo retenido: un
    -- contraasiento resta); si no (lo traído de Diez), la de la regla de arriba.
    select m0.*,
           case when m0.base_linea is not null then sign(m0.retenido) * abs(m0.base_linea)
                else case m0.tipo when '115' then m0.b621 when '111_nomina' then m0.b640 when '111_profesional' then m0.bgasto end end as base
      from m0
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'asiento', m.id, 'fecha', m.entry_date, 'serie', m.series, 'numero', m.number, 'concepto', m.concept, 'estado', m.status,
           'tipo', m.tipo, 'retenido', round(m.retenido, 2),
           'base', round(m.base, 2), 'tipo_retencion', m.tipo_linea,
           'perceptor', case when m.tipo in ('115', '111_profesional') then m.perceptor end,
           'perceptor_nombre', case when m.tipo in ('115', '111_profesional') then m.perceptor_nombre end,
           'cuentas_4751', m.cuentas_4751) order by m.entry_date, m.series, m.number), '[]'),
         jsonb_build_object(
           '115', jsonb_build_object('asientos', count(*) filter (where m.tipo = '115'),
                                     'base', round(coalesce(sum(m.base) filter (where m.tipo = '115'), 0), 2),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = '115'), 0), 2)),
           '111_nomina', jsonb_build_object('asientos', count(*) filter (where m.tipo = '111_nomina'),
                                     'base', round(coalesce(sum(m.base) filter (where m.tipo = '111_nomina'), 0), 2),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = '111_nomina'), 0), 2)),
           '111_profesional', jsonb_build_object('asientos', count(*) filter (where m.tipo = '111_profesional'),
                                     'base', round(coalesce(sum(m.base) filter (where m.tipo = '111_profesional'), 0), 2),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = '111_profesional'), 0), 2)),
           'sin_modelo', jsonb_build_object('asientos', count(*) filter (where m.tipo = 'sin_modelo'),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = 'sin_modelo'), 0), 2)),
           'otro_modelo', jsonb_build_object('asientos', count(*) filter (where m.tipo = 'otro_modelo'),
                                     'retenido', round(coalesce(sum(m.retenido) filter (where m.tipo = 'otro_modelo'), 0), 2)),
           'pagos', count(*) filter (where m.tipo = 'pago'),
           'aperturas', count(*) filter (where m.tipo = 'apertura'))
    into v_asientos, v_sumas
    from m;

  -- Los perceptores distintos con algo retenido (un contraasiento lo deja a cero).
  v_sumas := jsonb_set(jsonb_set(v_sumas, '{115,perceptores}', to_jsonb((
      select count(*) from (select a->>'perceptor' from jsonb_array_elements(v_asientos) a where a->>'tipo' = '115' and a->>'perceptor' is not null
                             group by 1 having abs(sum((a->>'retenido')::numeric)) >= 0.005) s))),
    '{111_profesional,perceptores}', to_jsonb((
      select count(*) from (select a->>'perceptor' from jsonb_array_elements(v_asientos) a where a->>'tipo' = '111_profesional' and a->>'perceptor' is not null
                             group by 1 having abs(sum((a->>'retenido')::numeric)) >= 0.005) s)));

  -- Cada línea de la 640 de las nóminas, para explicar una diferencia con lo presentado.
  select coalesce(jsonb_agg(jsonb_build_object('asiento', je.id, 'fecha', je.entry_date, 'importe', round(l.debit - l.credit, 2),
                                               'concepto', coalesce(l.concept, je.concept)) order by je.entry_date, l.position), '[]')
    into v_640
    from public.journal_line l join public.journal_entry je on je.id = l.entry_id
    join public.company_account ca on ca.id = l.company_account_id
   where je.id in (select (a->>'asiento')::uuid from jsonb_array_elements(v_asientos) a where a->>'tipo' = '111_nomina')
     and ca.code like '640%';

  -- La 621 entera del periodo (también los alquileres sin retención) y el haber de cada subcuenta de la 4751.
  select coalesce(sum(l.debit - l.credit), 0) into v_621
    from public.journal_line l join public.journal_entry je on je.id = l.entry_id
    join public.company_account ca on ca.id = l.company_account_id
   where je.account_id = c.account_id and je.company_id = p_company and je.status in ('validado', 'anulado')
     and je.entry_date between v_desde and v_hasta and ca.code like '621%';
  select coalesce(jsonb_agg(jsonb_build_object('cuenta', q.code, 'nombre', q.nombre, 'haber', q.haber, 'debe', q.debe) order by q.code), '[]')
    into v_4751
    from (select ca.code, ca.name as nombre, round(sum(l.credit), 2) as haber, round(sum(l.debit), 2) as debe
            from public.journal_line l join public.journal_entry je on je.id = l.entry_id
            join public.company_account ca on ca.id = l.company_account_id
           where je.account_id = c.account_id and je.company_id = p_company and je.status in ('validado', 'anulado')
             and je.entry_date between v_desde and v_hasta and ca.code like '4751%'
             and je.source_type not in ('opening', 'closing')
             and not exists (select 1 from public.journal_line g join public.company_account gc on gc.id = g.company_account_id
                              where g.entry_id = je.id and gc.code ~ '^(10|11|12)')
           group by 1, 2) q;

  return jsonb_build_object('desde', v_desde, 'hasta', v_hasta, 'origen', 'diario', 'asientos', v_asientos, 'sumas', v_sumas,
                            'lineas_640', v_640, 'cuenta_621', round(v_621, 2), 'cuentas_4751', v_4751);
end $function$;
revoke all on function public.conta_impuesto_retenciones_diario(uuid, integer, text) from public, anon;
grant execute on function public.conta_impuesto_retenciones_diario(uuid, integer, text) to authenticated, service_role;
