-- scripts/conta/produccion/cuentas/qbo-emitidas-i2azfe.sql
--
-- QBO · Las 394 emitidas que no cuadraban con ERP10 (0900 y 0910) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números, códigos y huellas (T11: ni nombres ni NIF). Todo hasta el 31/10/2026, el día antes del de inicio: no crece solo.
--   1. El libro de emitidas por trimestre: líneas, base y cuota. Con la tanda sube lo que ERP10 ya liquidó (5.386,74 € hasta septiembre de
--      2026) y 29,40 € de octubre.
--   2. Los asientos de esos años: cuántos, sus apuntes y su debe. No se mueven.
--   3. Las facturas emitidas traídas, con su asiento (357 más con la tanda) y sueltas (87 menos).
--   4. Lo que ve el cuadre de cada noche: facturas con libro (o de solo suplidos) y fuera de él.
--   5. Facturas cuyo número no es el del concepto de su asiento: 7 → 0.
--   6. La cadena de huellas: eslabones que no cuadran (0 siempre).
select clave, valor from (
  select 1 o, 'libro de emitidas · ' || to_char(date_trunc('quarter', v.issue_date), 'YYYY "T"Q') || ' · líneas · base · cuota' clave,
         count(*) || ' · ' || sum(v.tax_base) || ' · ' || sum(v.tax_amount) valor
    from public.vat_book_entry v
   where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.book = 'issued' and v.voided_at is null and v.issue_date between date '2025-01-01' and date '2026-10-31'
   group by date_trunc('quarter', v.issue_date)
  union all
  select 2, 'asientos ' || extract(year from j.entry_date) || ' · cuántos · apuntes · debe', count(distinct j.id) || ' · ' || count(l.id) || ' · ' || sum(l.debit)
    from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status = 'validado' and j.entry_date between date '2025-01-01' and date '2026-10-31'
   group by extract(year from j.entry_date)
  union all
  select 3, 'facturas traídas ' || i.fiscal_year || ' · con asiento · sueltas', count(i.entry_id) || ' · ' || count(*) filter (where i.entry_id is null)
    from public.customer_invoice i
   where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.origin = 'traida' and i.issue_date between date '2025-01-01' and date '2026-10-31'
   group by i.fiscal_year
  union all
  -- quieta: solo mira hasta el 31/10/2026, y ese tramo solo lo cambia esta tanda
  select 4, 'cuadre de cada noche · facturas · fuera del libro',
         count(*) filter (where not coalesce((x->>'fueraDelLibro')::boolean, false)) || ' · ' || count(*) filter (where (x->>'fueraDelLibro')::boolean)
    from jsonb_array_elements(public.conta_erp10_cuadre_sociedad_emitidas('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2025-01-01', date '2026-10-31')) x
  union all
  select 5, 'facturas con un número que no es el de su asiento', count(*)::text
    from public.customer_invoice i join public.journal_entry j on j.id = i.entry_id
   where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.origin = 'traida' and j.external_series = '1' and j.source_type = 'migrated'
     and j.entry_date between date '2025-01-01' and date '2026-10-31' and i.number_text is distinct from split_part(j.concept, '-', 1)
  union all
  -- quieta: un asiento nuevo de QBO se encadena bien al validarse; solo cambia el número si se rompe un eslabón
  select 6, 'QBO · eslabones de la cadena que no cuadran',
         case when exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
              then public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4')::text else 'sin la empresa de QBO' end
) z order by o, clave;
