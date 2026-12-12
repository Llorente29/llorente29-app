-- scripts/conta/produccion/cuentas/a21b-como-en-erp10.sql
-- A21b (2100) · LO QUE CUENTA LA TANDA. SOLO LEE.
select clave, valor from (
  -- quieta: las 10 de Contasimple de noviembre de QBO solo las toca esta tanda
  select 1 o, 'Contasimple de noviembre con la 70500001' clave,
         (select count(distinct ci.id)::text from public.customer_invoice ci join public.journal_line l on l.entry_id = ci.entry_id
            join public.company_account a on a.id = l.company_account_id
           where ci.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and ci.series_code = '3' and ci.issue_date = date '2026-11-30' and a.code = '70500001') valor
  union all
  -- quieta: esos 11 envíos solo los toca esta tanda
  select 2, 'Envíos a ERP10 de QBO en ERP10',
         (select count(*)::text from public.conta_erp10_envio e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.estado = 'en_erp10')
  union all
  -- quieta: solo la cambia esta tanda
  select 3, 'Huella de journal_line_inalterable', md5((select prosrc from pg_proc where oid = 'public.journal_line_inalterable()'::regprocedure))
) q order by o;
