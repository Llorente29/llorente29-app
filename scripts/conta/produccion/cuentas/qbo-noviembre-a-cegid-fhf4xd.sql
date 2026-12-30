-- scripts/conta/produccion/cuentas/qbo-noviembre-a-cegid-fhf4xd.sql
--
-- QBO · cerrar noviembre: los dos asientos que no han llegado a ERP10 (20261229T2350 y T2355) · LO QUE CUENTA LA TANDA, antes, con la tanda (en el ensayo) y después.
-- SOLO LEE. Solo números (T11). En staging, que no tiene la empresa, 0 antes y después.
--   1 y 2. El banco a 30/11 y a 31/10: no se mueven.
--   3. Suplidos recibidos de noviembre frenados: de 1 a 0.
--   4. Envíos de noviembre de asientos parados tras tres intentos: de 1 a 0.
select clave, valor from (
  -- quieta: el banco de QBO a 30/11 está cerrado
  select 1 o, 'banco de QBO a 30/11, en céntimos' clave, (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-11-30')::text valor
  union all
  -- quieta: octubre está cerrado
  select 2, 'banco de QBO a 31/10, en céntimos', (select coalesce(round(sum(l.debit - l.credit) * 100), 0)::bigint from public.journal_line l join public.journal_entry j on j.id = l.entry_id
    join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '57200000' and j.entry_date <= date '2026-10-31')::text
  union all
  -- quieta: solo hay uno y solo lo suelta esta tanda
  select 3, 'suplidos recibidos de noviembre frenados', (select count(*) from public._conta_x36_suplidos('58e574ec-012a-4483-9f5b-3501cc023ba4', date '2026-11-01') s
    where public._conta_erp10_factura_frenada('58e574ec-012a-4483-9f5b-3501cc023ba4', s.entry_id))::text
  union all
  -- quieta: solo hay uno y solo lo suelta esta tanda
  select 4, 'asientos de noviembre parados tras tres intentos', (select count(*) from public.conta_erp10_envio v join public.journal_entry j on j.id = v.entry_id
    where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.clase = 'asiento' and v.estado = 'no_pudo' and v.intentos >= 3 and j.status = 'validado'
      and j.entry_date between date '2026-11-01' and date '2026-11-30')::text
) z order by o, clave;
