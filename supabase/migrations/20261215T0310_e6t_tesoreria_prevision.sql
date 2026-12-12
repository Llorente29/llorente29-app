-- supabase/migrations/20261215T0310_e6t_tesoreria_prevision.sql
--
-- E6t · Los datos de la pestaña «Tesorería» de Análisis (maqueta E6, estado c, aprobada por Julio el 07/12): lo que hay
-- en los bancos hoy y lo que se prevé que entre y salga en los 90 días siguientes. Una función nueva que SOLO LEE
-- (security invoker, con la RLS de quien lee). No cambia ninguna tabla ni ninguna función que ya exista.
--
-- De dónde sale cada cosa (nada se inventa; lo estimado lo dice):
--   · En bancos: el saldo de cierre del último extracto de cada cuenta de banco activa (bank_statement), con su fecha.
--     Una cuenta sin extracto sale sin saldo.
--   · El ritmo de cada semana: lo que entró y salió por las cuentas 57 en las 12 semanas antes de hoy, por asiento
--     (un traspaso entre cuentas propias suma cero y no cuenta). Fuera del ritmo, lo que va con fecha propia abajo y
--     la financiación: nóminas (465), Seguridad Social (476), Hacienda (475), préstamos y aplazamientos (17, 52), socios
--     (55) y el alquiler de los contratos.
--   · Con fecha propia, en los 90 días:
--       nóminas: lo que deja a pagar en la 465 el asiento de la nómina (el que lleva 640), media de los 3 últimos meses
--         cerrados con nómina, el último día del mes;
--       seguros sociales: igual con la 476 donde hay 640 o 642 (la parte del trabajador y la de la empresa), el último
--         día del mes siguiente;
--       IVA (303): la 477 menos la 472 apuntadas en el trimestre hasta hoy; retenciones (111 y 115): la 4751 apuntada
--         en el trimestre hasta hoy. El día, el del modelo en Obligaciones si está; si no, el 20 del mes siguiente al
--         trimestre (el IVA del 4.º, el 30 de enero). Si el modelo ya tiene importe calculado, ese.
--       préstamos y aplazamientos: las cuotas de su cuadro; alquileres: el importe del contrato con su IVA y su
--         retención, el día del mes del contrato.

create or replace function public.conta_tesoreria_prevision(p_company uuid, p_hoy date default null)
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_hoy   date := coalesce(p_hoy, (now() at time zone 'Europe/Madrid')::date);
  v_fin   date;
  v_desde date;
  v_m0    date;   -- el primer día del mes de hoy
  v_bancos jsonb; v_ritmo jsonb; v_salidas jsonb; v_cuentas_contrato text[];
begin
  if not exists (select 1 from public.company where id = p_company) then
    raise exception 'No ves esa empresa.' using errcode = '42501';
  end if;
  v_fin := v_hoy + 90;
  v_desde := v_hoy - 84;
  v_m0 := date_trunc('month', v_hoy)::date;

  -- ── En bancos: el último extracto de cada cuenta ──
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nombre', coalesce(nullif(t.short_name, ''), t.name),
           'saldo', s.closing_balance, 'fecha', s.period_to) order by t.is_default desc, t.name), '[]')
    into v_bancos
    from public.treasury_account t
    left join lateral (select b.closing_balance, b.period_to from public.bank_statement b
                        where b.treasury_account_id = t.id and b.period_to <= v_hoy
                        order by b.period_to desc, b.imported_at desc limit 1) s on true
   where t.company_id = p_company and t.is_active and t.kind = 'bank';

  select coalesce(array_agg(distinct x), '{}') into v_cuentas_contrato
    from public.recurring_contract c, unnest(array[c.creditor_account, c.expense_account]) x
   where c.company_id = p_company and c.is_active and c.kind = 'alquiler' and x is not null;

  -- ── El ritmo de las 12 semanas antes de hoy ──
  with mov as (
    select e.id, sum(l.debit - l.credit) as neto
      from public.journal_entry e
      join public.journal_line l on l.entry_id = e.id
      join public.company_account a on a.id = l.company_account_id
     where e.company_id = p_company and e.status = 'validado' and e.entry_date between v_desde and v_hoy - 1
       and coalesce(a.template_code, a.code) like '57%'
     group by e.id having round(sum(l.debit - l.credit), 2) <> 0
  ), clase as (
    select m.id, m.neto,
           bool_or(coalesce(a.template_code, a.code) ~ '^(465|475|476|17|52|55)' or a.code = any(v_cuentas_contrato)) as aparte
      from mov m
      join public.journal_line l on l.entry_id = m.id
      join public.company_account a on a.id = l.company_account_id
     where coalesce(a.template_code, a.code) not like '57%'
     group by m.id, m.neto
  )
  select jsonb_build_object('desde', v_desde, 'hasta', v_hoy - 1, 'semanas', 12,
           'entradas', round(coalesce(sum(neto) filter (where neto > 0 and not aparte), 0) / 12, 2),
           'salidas', round(coalesce(-sum(neto) filter (where neto < 0 and not aparte), 0) / 12, 2))
    into v_ritmo from clase;

  -- ── Lo que sale con fecha propia ──
  with apuntes as (
    select e.id as asiento, coalesce(a.template_code, a.code) as tc, e.entry_date, l.debit, l.credit
      from public.journal_entry e
      join public.journal_line l on l.entry_id = e.id
      join public.company_account a on a.id = l.company_account_id
     where e.company_id = p_company and e.status = 'validado'
       and e.entry_date between least((v_m0 - interval '4 months')::date, date_trunc('quarter', v_hoy - 120)::date) and v_hoy
       and coalesce(a.template_code, a.code) ~ '^(465|476|472|477|4751|640|642)'
  ), nomina as (   -- lo que deja a pagar el asiento de la nómina: la 465 donde hay sueldos (640), la 476 donde hay sueldos o SS (640, 642)
    select date_trunc('month', p.entry_date)::date as mes,
           sum(p.credit) filter (where p.tc like '465%' and exists (select 1 from apuntes q where q.asiento = p.asiento and q.tc like '640%')) as nominas,
           sum(p.credit) filter (where p.tc like '476%' and exists (select 1 from apuntes q where q.asiento = p.asiento and q.tc ~ '^64[02]')) as ss
      from apuntes p
     where p.entry_date >= (v_m0 - interval '4 months')::date and p.entry_date < v_m0
     group by 1
  ), medias as (   -- la media de los (hasta) 3 últimos meses cerrados que tienen nómina
    select round(coalesce(avg(nominas) filter (where rn <= 3), 0), 2) as nominas, round(coalesce(avg(ss) filter (where rs <= 3), 0), 2) as ss
      from (select nominas, ss,
                   row_number() over (order by (nominas > 0) desc nulls last, mes desc) as rn,
                   row_number() over (order by (ss > 0) desc nulls last, mes desc) as rs
              from nomina) x
     where coalesce(nominas, 0) > 0 or coalesce(ss, 0) > 0
  ), fines as (     -- el último día de cada mes en los 90 días
    select (date_trunc('month', d) + interval '1 month - 1 day')::date as dia
      from generate_series(v_m0, v_fin, interval '1 month') d
  ), trimestres as (   -- los trimestres cuyo pago cae en los 90 días
    select q::date as ini, (q + interval '3 months - 1 day')::date as fin, extract(quarter from q)::int as n, extract(year from q)::int as anio
      from generate_series(date_trunc('quarter', v_hoy - 120), date_trunc('quarter', v_hoy), interval '3 months') q
  ), hacienda as (
    select t.*, f.form, f.texto, f.cuenta,
           case f.form when '303' then round(coalesce(sum(ap.credit) filter (where ap.tc like '477%'), 0) - coalesce(sum(ap.debit) filter (where ap.tc like '472%'), 0), 2)
                       else round(coalesce(sum(ap.credit) filter (where ap.tc like '4751%'), 0), 2) end as apuntado
      from trimestres t
      cross join (values ('303', 'IVA', '477'), ('111', 'Retenciones · 111 y 115', '4751')) f(form, texto, cuenta)
      left join apuntes ap on ap.entry_date between t.ini and least(t.fin, v_hoy)
     group by t.ini, t.fin, t.n, t.anio, f.form, f.texto, f.cuenta
  ), hacienda_dia as (
    select h.*, r.amount as calculado, r.status as estado, r.result_kind as resultado,
           coalesce(r.due_date, case when h.form = '303' and h.n = 4 then make_date(h.anio + 1, 1, 30)
                                     else (h.fin + interval '20 days')::date end) as dia
      from hacienda h
      left join lateral (select x.due_date, nullif(x.amount, 0) as amount, x.status, x.result_kind from public.tax_return x
                          where x.company_id = p_company and x.form_code = h.form and x.fiscal_year = h.anio and x.period = h.n || 'T'
                            and x.kind = 'normal'
                          order by x.created_at desc limit 1) r on true
  ), todo as (
    select f.dia as fecha, 'nominas' as tipo, 'Nóminas' as concepto, to_char(f.dia, 'YYYY-MM') as mes, -m.nominas as importe, '465' as cuenta, true as estimado
      from fines f, medias m where m.nominas > 0 and f.dia > v_hoy and f.dia <= v_fin
    union all
    select f.dia, 'seguridad_social', 'Seguros sociales', to_char(f.dia - interval '1 month', 'YYYY-MM'), -m.ss, '476', true
      from fines f, medias m where m.ss > 0 and f.dia > v_hoy and f.dia <= v_fin
    union all
    select h.dia, 'hacienda', case when h.form = '303' then 'Modelo 303 · ' || h.n || '.º trimestre' else h.texto end, null,
           -coalesce(h.calculado, h.apuntado), h.cuenta, h.calculado is null
      from hacienda_dia h where h.dia > v_hoy and h.dia <= v_fin and coalesce(h.calculado, h.apuntado) > 0
       and coalesce(h.estado, '') not in ('paid', 'offset', 'refunded', 'not_required')   -- ya pagado, compensado, devuelto o sin obligación
       and coalesce(h.resultado, 'to_pay') = 'to_pay'                                    -- a devolver, a compensar o a cero: no sale nada
    union all
    select (s ->> 'fecha')::date, c.kind, c.name, null, -(s ->> 'cuota')::numeric, coalesce(c.short_capital_account, c.capital_account), false
      from public.recurring_contract c, jsonb_array_elements(case when jsonb_typeof(c.schedule) = 'array' then c.schedule else '[]' end) s
     where c.company_id = p_company and c.is_active and c.kind in ('prestamo', 'aplazamiento')
       and (s ->> 'fecha')::date > v_hoy and (s ->> 'fecha')::date <= v_fin
    union all
    select d.dia, 'alquiler', c.name, null,
           -round(c.amount * (1 + coalesce(tr.rate, 0) / 100 - case when coalesce(c.withholding_exempt, false) then 0 else coalesce(wr.rate, 0) / 100 end), 2),
           coalesce(c.creditor_account, c.expense_account), false
      from public.recurring_contract c
      left join public.tax_rate tr on tr.id = c.vat_rate_id
      left join public.withholding_rate wr on wr.id = c.withholding_rate_id
      cross join lateral (select make_date(extract(year from g)::int, extract(month from g)::int,
                                           least(coalesce(c.day_of_month, 1)::int, extract(day from (g + interval '1 month - 1 day'))::int)) as dia
                            from generate_series(v_m0, v_fin, interval '1 month') g) d
     where c.company_id = p_company and c.is_active and c.kind = 'alquiler' and coalesce(c.amount, 0) > 0
       and d.dia > v_hoy and d.dia <= v_fin
       and (c.starts_on is null or d.dia >= c.starts_on) and (c.ends_on is null or d.dia <= c.ends_on)
  )
  select coalesce(jsonb_agg(jsonb_build_object('fecha', fecha, 'tipo', tipo, 'concepto', concepto, 'mes', mes, 'importe', round(importe, 2),
           'cuenta', cuenta, 'estimado', estimado) order by fecha, importe), '[]')
    into v_salidas from todo where round(importe, 2) <> 0;

  return jsonb_build_object('hoy', v_hoy, 'hasta', v_fin, 'bancos', v_bancos, 'ritmo', v_ritmo, 'salidas', v_salidas);
end;
$$;
comment on function public.conta_tesoreria_prevision(uuid, date) is
  'E6t. La tesorería de una empresa para «Análisis»: el saldo del último extracto de cada banco; el ritmo de entradas y salidas por semana de las 12 semanas antes de hoy (por las 57, sin traspasos ni lo que va con fecha propia); y lo que sale con fecha en los 90 días (nóminas y seguros sociales por la media de 3 meses, IVA y retenciones con lo apuntado en el trimestre o el importe del modelo si no está pagado, cuotas de préstamos y aplazamientos, alquileres). Solo lee; con la RLS de quien lee.';
revoke all on function public.conta_tesoreria_prevision(uuid, date) from public, anon;
grant execute on function public.conta_tesoreria_prevision(uuid, date) to authenticated;
