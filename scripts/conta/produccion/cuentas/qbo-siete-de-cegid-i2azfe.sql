-- scripts/conta/produccion/cuentas/qbo-siete-de-cegid-i2azfe.sql
--
-- QBO · Las 7 facturas que solo estaban en la facturación de Cegid (1230) y el PDF que falta (1240) · LO QUE CUENTA LA TANDA, antes, con la
-- tanda (en el ensayo) y después. SOLO LEE. Solo números y códigos (T11: ni nombres ni NIF).
--   1. Las 7, por su número: 0 → 7, con base, IVA y total (1.678,68 · 301,20 · 1.979,88).
--   2. Su línea en el libro de emitidas: 0 → 7, con su cuota.
--   3. Las cuentas de sus clientes, solo con sus asientos y los de su cobro: el saldo a favor de seis pasa a 0; la del abono, −48,40.
--   4. Los cobros enlazados a ellas: 0 → 6 por 2.028,28.
--   5. La cadena de huellas: 0 siempre.
--   6. Los asientos de cobro que ya existían: sus seis importes, los mismos.
-- quieta: solo mira estas 7 facturas y los asientos de sus 6 cobros, por su número; nadie más los escribe mientras dura el ensayo
with s(numero, cuenta, cobro) as (values
  ('2026/1/2745', '43001262', '28311146-97bd-49b9-bd33-cf98754c9681'::uuid), ('2026/1/2746', '43000159', '7b602b2a-0c9a-4ae6-9da3-efa43e72b3ad'), ('2026/1/2747', '43001263', '034bb904-a70e-4778-89a6-21b68f1f006f'),
  ('2026/1/2748', '43001263', 'a0edc3d7-763d-400b-81f7-02585fbb5840'), ('2026/1/2749', '43000341', '010293c5-2715-42fe-903b-9a0ecd44e952'), ('2026/4/12', '43000718', '189eb5e4-b269-457f-ac13-5248ad50d9fa'),
  ('2026/2/37', '43000447', null)),
f as (select s.*, i.id, i.entry_id, i.base, i.tax, i.total from s left join public.customer_invoice i on i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.number_text = s.numero and i.status = 'emitida')
select clave, valor from (
  -- quieta: solo mira estas 7 facturas y los asientos de sus 6 cobros, por su número; nadie más los escribe mientras dura el ensayo
  select 1 o, 'las 7 en Sumied · cuántas · base · IVA · total' clave, count(id) || ' · ' || coalesce(sum(base), 0) || ' · ' || coalesce(sum(tax), 0) || ' · ' || coalesce(sum(total), 0) valor from f
  union all
  -- quieta: solo mira estas 7 facturas y los asientos de sus 6 cobros, por su número; nadie más los escribe mientras dura el ensayo
  select 2, 'en el libro de emitidas · líneas · base · cuota', count(v.id) || ' · ' || coalesce(sum(v.tax_base), 0) || ' · ' || coalesce(sum(v.tax_amount), 0)
    from f join public.vat_book_entry v on v.entry_id = f.entry_id and v.book = 'issued' and v.voided_at is null
  union all
  -- quieta: solo mira estas 7 facturas y los asientos de sus 6 cobros, por su número; nadie más los escribe mientras dura el ensayo
  select 3, 'saldo de sus asientos en la cuenta ' || f.cuenta, coalesce(sum(l.debit - l.credit), 0)::text
    from f left join public.journal_line l on l.entry_id in (f.entry_id, f.cobro) and l.company_account_id = (select a.id from public.company_account a where a.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and a.code = f.cuenta)
   group by f.cuenta
  union all
  -- quieta: solo mira estas 7 facturas y los asientos de sus 6 cobros, por su número; nadie más los escribe mientras dura el ensayo
  select 4, 'cobros enlazados · cuántos · importe', count(p.id) || ' · ' || coalesce(sum(p.amount), 0) from f join public.customer_invoice_payment p on p.invoice_id = f.id
  union all
  -- quieta: un asiento nuevo de QBO se encadena bien al validarse; solo cambia el número si se rompe un eslabón
  select 5, 'QBO · eslabones de la cadena que no cuadran', case when exists (select 1 from public.company where id = '58e574ec-012a-4483-9f5b-3501cc023ba4')
              then public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4')::text else 'sin la empresa de QBO' end
  union all
  -- quieta: solo mira estas 7 facturas y los asientos de sus 6 cobros, por su número; nadie más los escribe mientras dura el ensayo
  select 6, 'los seis cobros · asientos · importe', count(distinct l.entry_id) || ' · ' || coalesce(sum(l.credit), 0) from s join public.journal_line l on l.entry_id = s.cobro
) z order by o, clave;
