-- scripts/conta/produccion/cuentas/k14b-qbo-noviembre.sql
--
-- K14b · QBO Integrity · la 1241b (los 4 ingresos de GoCardless de noviembre, otra vez casados en la 57200000) · LO QUE
-- CUENTA LA TANDA, antes y después. SOLO LEE. Sin vuelta atrás: lo que arregla se mide como lo que está MAL (0 después),
-- para que lo esperado valga igual en producción y en staging (donde no hay QBO Integrity). Los saldos, como diferencia
-- con los 4 ingresos (19.506,48 €): 0.00 después. Todo de QBO Integrity (regla 9).
select clave, valor from (
  select 0 o, 'QBO · ingresos de GoCardless de noviembre sin casar en la 57200000' clave,
         count(*)::text valor
    -- quieta: los pagos de GoCardless de noviembre de QBO solo los casa esta tanda durante el ensayo
    from public.conta_gc_payout p
   where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
     and p.gc_id in ('PO01M6NP12C08CMKAB0XKK9YMMJF', 'PO01M6R89GVPEK95R0K71AK85PJ9', 'PO01M6ZZN4Q8QRBP1CKCRV9D3CAV', 'PO01M7Q58G3H283TS3DPG4T42MXP')
     and not exists (select 1 from public.bank_match b join public.journal_entry e on e.id = b.journal_entry_id and e.status = 'validado'
                       join public.journal_line jl on jl.entry_id = e.id join public.company_account ca on ca.id = jl.company_account_id
                      where b.id = p.match_id and b.status = 'vivo' and ca.code = '57200000')
  union all
  select 0, 'QBO · 57200000 · saldo de Sumied menos los 4 ingresos de noviembre',
         to_char(coalesce((select sum(coalesce(l.debit, 0) - coalesce(l.credit, 0)) from public.journal_line l join public.journal_entry e on e.id = l.entry_id
                             join public.company_account ca on ca.id = l.company_account_id
                            where ca.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and ca.code = '57200000' and e.source_type <> 'migrated' and e.status = 'validado'), 0)
                 - coalesce((select sum(p.importe) from public.conta_gc_payout p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
                              and p.gc_id in ('PO01M6NP12C08CMKAB0XKK9YMMJF', 'PO01M6R89GVPEK95R0K71AK85PJ9', 'PO01M6ZZN4Q8QRBP1CKCRV9D3CAV', 'PO01M7Q58G3H283TS3DPG4T42MXP')), 0),
                 'FM9999999990.00')
    -- quieta: en las 5720 de QBO solo apunta el agente de Bancos, y durante el ensayo nadie concilia en QBO
  union all
  select 0, 'QBO · 57200002 · saldo de Sumied más los 4 ingresos de noviembre',
         to_char(coalesce((select sum(coalesce(l.debit, 0) - coalesce(l.credit, 0)) from public.journal_line l join public.journal_entry e on e.id = l.entry_id
                             join public.company_account ca on ca.id = l.company_account_id
                            where ca.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and ca.code = '57200002' and e.source_type <> 'migrated' and e.status = 'validado'), 0)
                 + coalesce((select sum(p.importe) from public.conta_gc_payout p where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
                              and p.gc_id in ('PO01M6NP12C08CMKAB0XKK9YMMJF', 'PO01M6R89GVPEK95R0K71AK85PJ9', 'PO01M6ZZN4Q8QRBP1CKCRV9D3CAV', 'PO01M7Q58G3H283TS3DPG4T42MXP')), 0),
                 'FM9999999990.00')
    -- quieta: en las 5720 de QBO solo apunta el agente de Bancos, y durante el ensayo nadie concilia en QBO
  union all
  select 0, 'QBO · eslabones rotos de la cadena del diario',
         public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4')::text
    -- quieta: la cadena de QBO solo crece al validar, y nadie valida en QBO durante el ensayo
  union all
  select 1, 'QBO · movimientos: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', m.id, m.amount, m.op_date, m.treasury_account_id, m.before_cutover), ';' order by m.id)), 12), 'ninguno')
    from public.bank_movement m where m.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and m.created_at < timestamptz '2026-11-26 14:00:00+01'
  union all
  select 1, 'QBO · traídos de ERP10: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', e.id, e.status, e.hash), ';' order by e.id)), 12), 'ninguno')
    -- quieta: lo traído de ERP10 solo cambia al traer o dar por bueno, y nadie lo hace en QBO durante el ensayo
    from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.source_type = 'migrated'
  union all
  select 1, 'QBO · cobros casados del K14: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', c.movement_id, c.estado, c.party_id, c.importe), ';' order by c.movement_id)), 12), 'ninguno')
    -- quieta: el motor del K14 solo escribe al leer un extracto, y nadie lee extractos de QBO durante el ensayo
    from public.conta_banco_cobro c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
) t order by o, clave;
