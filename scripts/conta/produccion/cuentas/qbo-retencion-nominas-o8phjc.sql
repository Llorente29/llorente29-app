-- scripts/conta/produccion/cuentas/qbo-retencion-nominas-o8phjc.sql
--
-- QBO · la retención de las nóminas de octubre a diciembre, a su cuenta (20261229T0200 y 20261229T0210) · LO QUE CUENTA LA TANDA. SOLO LEE. Solo números (T11).
--   1. El saldo de la 47500000 de QBO: de 6.655,02 a 0,00 (en staging, sin QBO, 0 antes y después).
--   2. Lo retenido por nóminas de octubre a diciembre en la 47510015: de 0,00 a 6.655,02.
--   3. Funciones del 111 y del 190 con el tipo «trabajo» en su sitio: de 0 a 2.
--   4. Las tres nóminas traídas de ERP10: no se mueven.
select clave, valor from (
  -- quieta: el IVA del 4T no se liquida hasta enero; nadie más apunta en esa cuenta
  select 1 o, 'saldo de la 47500000' clave, (select coalesce(sum(l.credit - l.debit), 0)::numeric(14,2) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
      join public.company_account a on a.id = l.company_account_id where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '47500000')::text valor
  union all
  -- quieta: solo la mueve esta tanda, con su tipo «trabajo»
  select 2, 'retención de nóminas en la 47510015', (select coalesce(sum(l.credit - l.debit), 0)::numeric(14,2) from public.journal_line l join public.journal_entry j on j.id = l.entry_id
      join public.company_account a on a.id = l.company_account_id join public.withholding_rate w on w.id = l.withholding_rate_id
     where j.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and j.status in ('validado', 'anulado') and a.code = '47510015' and w.code = 'trabajo')::text
  union all
  -- quieta: dos funciones, que solo cambia esta tanda
  select 3, 'funciones del 111 y del 190 con las nóminas en su sitio, de 2', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('conta_impuesto_retenciones_diario', 'conta_impuesto_190_calcular') and p.prosrc like '%o8phjc%')::text
  union all
  -- quieta: tres asientos validados, por su id
  select 4, 'las tres nóminas traídas de ERP10 · apuntes · debe', count(l.id) || ' · ' || coalesce(sum(l.debit), 0)
    from public.journal_line l where l.entry_id in ('6f8f665c-74c2-4f30-8686-2d66357b2bc3', 'f10acd34-727e-46a6-adbd-6bfb4ce6a9f4', 'd9c1c5ef-6ad7-406b-839f-706336ad9075')
) z order by o, clave;
