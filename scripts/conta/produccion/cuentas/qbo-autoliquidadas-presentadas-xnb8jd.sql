-- scripts/conta/produccion/cuentas/qbo-autoliquidadas-presentadas-xnb8jd.sql
--
-- QBO · Las 85 compras autoliquidadas de los trimestres presentados (1900) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números, códigos y huellas (T11: ni nombres ni NIF).
--   1. Las recibidas traídas de ERP10 que son autoliquidadas (su asiento lleva 477), por trimestre: con el tipo corriente y con el suyo. Del 1T de
--      2025 al 3T de 2026 pasan de 85 · 5.623,01 a 0; las del 4T de 2026 no se mueven.
--   2. Esas compras en el libro, por trimestre: lo que devengan (sube), lo que se deduce (igual) y lo de la UE (nada).
--   3. Los asientos de 2025 a octubre de 2026: cuántos, sus apuntes y su debe. No se mueven.
--   4. Lo que devengó cada liquidación de I.V.A. de ERP10, y la 477 de ese trimestre: iguales, y no se mueven.
--   5. La cadena de huellas: eslabones que no cuadran (0 siempre).
with a as (
  select j.id, j.entry_date, l.id as linea, l.debit - l.credit as cuota, t.treatment
    from public.journal_entry j
    join public.journal_line l on l.entry_id = j.id and l.vat_book = 'received'
    join public.tax_rate t on t.id = l.tax_rate_id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.source_type = 'migrated'
     and j.entry_date between date '2025-01-01' and date '2026-11-30'
     and exists (select 1 from public.journal_line z join public.company_account c on c.id = z.company_account_id where z.entry_id = j.id and c.code like '477%')
)
select clave, valor from (
  select 1 o, 'autoliquidadas de ERP10 · ' || to_char(date_trunc('quarter', a.entry_date), 'YYYY "T"Q') || ' · con el tipo corriente · con el suyo' clave,
         count(*) filter (where a.treatment = 'taxed') || ' (' || coalesce(sum(a.cuota) filter (where a.treatment = 'taxed'), 0) || ') · ' ||
         count(*) filter (where a.treatment <> 'taxed') || ' (' || coalesce(sum(a.cuota) filter (where a.treatment <> 'taxed'), 0) || ')' valor
    from a group by date_trunc('quarter', a.entry_date)
  union all
  select 2, 'autoliquidadas de ERP10 · ' || to_char(date_trunc('quarter', a.entry_date), 'YYYY "T"Q') || ' en el libro · devengado · a deducir · de la UE',
         coalesce(sum(v.tax_amount) filter (where v.reverse_charge), 0) || ' · ' || coalesce(sum(v.deductible_amount), 0) || ' · ' || coalesce(sum(v.tax_amount) filter (where v.operation_key = '09'), 0)
    from a join public.vat_book_entry v on v.line_id = a.linea and v.voided_at is null
   where v.created_at < timestamptz '2026-12-23 04:00:00+00'
   group by date_trunc('quarter', a.entry_date)
  union all
  select 3, 'asientos de 2025 a octubre de 2026 · cuántos · apuntes · debe', count(distinct j.id) || ' · ' || count(l.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.entry_date between date '2025-01-01' and date '2026-10-31'
  union all
  select 4, 'la liquidación de ERP10 (serie 9) · ' || to_char(date_trunc('quarter', j.entry_date), 'YYYY "T"Q') || ' · su devengado · la 477 del trimestre sin ella',
         coalesce(sum(l.debit - l.credit) filter (where j.external_series = '9'), 0) || ' · ' || coalesce(sum(l.credit - l.debit) filter (where j.external_series is distinct from '9'), 0)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account c on c.id = l.company_account_id and c.code like '477%'
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.entry_date between date '2025-01-01' and date '2026-09-30'
   group by date_trunc('quarter', j.entry_date)
  union all
  -- quieta: un asiento nuevo de QBO se encadena bien al validarse; solo cambia el número si se rompe un eslabón
  select 5, 'QBO · eslabones de la cadena que no cuadran',
         case when exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
              then public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4')::text else 'sin la empresa de QBO' end
) z order by o, clave;
