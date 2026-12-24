-- scripts/conta/produccion/cuentas/qbo-centimo-al-21-i2azfe.sql
--
-- QBO · Las tres emitidas con un céntimo de base (1900) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después. SOLO LEE.
--   1. Las tres en el libro: exentas con base 0,03 y cuota 0 → al 21 % con base 0,03 y cuota 0.
--   2. Su asiento: el debe y el haber, los mismos; los apuntes, 9 → 12 (los tres de IVA a cero).
--   3. La cadena de huellas: 0 siempre.
-- quieta: solo mira estas tres facturas de marzo y agosto, por su número; nadie más las escribe mientras dura el ensayo
with f as (select i.id, i.entry_id from public.customer_invoice i where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.origin = 'traida' and i.number_text in ('2026/1/466', '2026/1/522', '2026/1/2070'))
select clave, valor from (
  -- quieta: solo mira estas tres facturas de marzo y agosto, por su número; nadie más las escribe mientras dura el ensayo
  select 1 o, 'las tres en el libro · al 21 % · exentas · base · cuota' clave, count(*) filter (where v.tax_rate = 21) || ' · ' || count(*) filter (where v.exempt_cause = 'E1') || ' · ' || coalesce(sum(v.tax_base), 0) || ' · ' || coalesce(sum(v.tax_amount), 0) valor
    from f join public.vat_book_entry v on v.entry_id = f.entry_id
  union all
  -- quieta: solo mira estas tres facturas de marzo y agosto, por su número; nadie más las escribe mientras dura el ensayo
  select 2, 'sus asientos · apuntes · debe · haber', count(l.id) || ' · ' || coalesce(sum(l.debit), 0) || ' · ' || coalesce(sum(l.credit), 0) from f join public.journal_line l on l.entry_id = f.entry_id
  union all
  -- quieta: un asiento nuevo de QBO se encadena bien al validarse; solo cambia el número si se rompe un eslabón
  select 3, 'QBO · eslabones de la cadena que no cuadran', case when exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
              then public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4')::text else 'sin la empresa de QBO' end
) z order by o, clave;
