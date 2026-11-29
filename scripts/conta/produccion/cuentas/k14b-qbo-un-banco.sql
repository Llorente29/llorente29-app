-- scripts/conta/produccion/cuentas/k14b-qbo-un-banco.sql
--
-- K14b · QBO Integrity, un solo banco (la 1241a) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1241 no tiene vuelta atrás: el ensayo comprueba que hace exactamente lo que declara su «esperado:». Lo que
-- arregla se mide de forma que lo esperado valga igual en producción y en staging (donde no hay QBO Integrity):
-- lo que está MAL, que queda en 0; lo de Sumied en cada subcuenta 5720, que queda en «0 · 0.00»; y la 57200004, que
-- queda «no existe». Lo traído de ERP10, en cada subcuenta y aparte: «como antes». Los 4 ingresos de GoCardless de
-- noviembre, con su asiento antes (3/34 a 3/37) y «ninguno» después (los vuelve a casar la 1241b). Todo de QBO
-- Integrity (regla 9), y los movimientos de las demás cuentas juntos. Corte fijo donde algo puede crecer.
select clave, valor from (
  select 0 o, 'QBO · bancos activos con el IBAN ···7181 que no son «CaixaBank» con la 57200000' clave,
         count(*)::text valor
    -- quieta: los bancos de QBO solo los toca esta tanda (nadie da de alta bancos durante el ensayo)
    from public.treasury_account t
   where t.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and t.kind = 'bank' and t.is_active and t.iban like '%7181'
     and not (t.name = 'CaixaBank' and exists (select 1 from public.company_account_link l join public.company_account ca on ca.id = l.company_account_id
                                                where l.entity = 'bank_account' and l.entity_id = t.id::text and l.role = 'principal' and ca.code = '57200000'))
  union all
  select 0, 'QBO · bancos de más con el mismo IBAN',
         coalesce(sum(n - 1), 0)::text
    -- quieta: los bancos de QBO solo los toca esta tanda (nadie da de alta bancos durante el ensayo)
    from (select count(*) n from public.treasury_account t where t.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and t.iban is not null group by t.iban) x
  union all
  select 0, 'QBO · movimientos que no están en «CaixaBank» con la 57200000',
         count(*)::text
    from public.bank_movement m
   where m.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and m.created_at < timestamptz '2026-11-26 14:00:00+01'
     and not exists (select 1 from public.treasury_account t join public.company_account_link l on l.entity = 'bank_account' and l.entity_id = t.id::text and l.role = 'principal'
                       join public.company_account ca on ca.id = l.company_account_id
                      where t.id = m.treasury_account_id and t.name = 'CaixaBank' and ca.code = '57200000')
  union all
  select 0, 'QBO · movimientos: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', m.id, m.amount, m.op_date, m.treasury_account_id), ';' order by m.id)), 12), 'ninguno')
    from public.bank_movement m where m.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and m.created_at < timestamptz '2026-11-26 14:00:00+01'
  union all
  select 0, 'QBO · movimientos con «antes del inicio» mal puesto',
         count(*)::text from public.bank_movement m
   where m.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and m.created_at < timestamptz '2026-11-26 14:00:00+01'
     and m.before_cutover is distinct from (m.op_date < date '2026-11-01')
  union all
  select 0, 'QBO · casados vivos de antes del 01/11',
         count(*)::text
    -- quieta: en QBO nadie concilia lo de antes del 01/11 (la tanda lo deshace y la base ya no deja casarlo)
    from public.bank_match b join public.bank_movement m on m.id = b.movement_id
   where m.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and m.created_at < timestamptz '2026-11-26 14:00:00+01'
     and b.status = 'vivo' and m.op_date < date '2026-11-01'
  union all
  select 0, 'QBO · noviembre · asientos de los 4 ingresos de GoCardless (05, 06, 09 y 18/11)',
         coalesce(string_agg(e.series || '/' || e.number, ' · ' order by p.llegada), 'ninguno')
    -- quieta: los pagos de GoCardless de noviembre de QBO solo los casa esta tanda (y la 1241b) durante el ensayo
    from public.conta_gc_payout p join public.bank_match b on b.id = p.match_id and b.status = 'vivo' join public.journal_entry e on e.id = b.journal_entry_id
   where p.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
     and p.gc_id in ('PO01M6NP12C08CMKAB0XKK9YMMJF', 'PO01M6R89GVPEK95R0K71AK85PJ9', 'PO01M6ZZN4Q8QRBP1CKCRV9D3CAV', 'PO01M7Q58G3H283TS3DPG4T42MXP')
  union all
  select 0, 'QBO · asientos de banco de Sumied (todos los estados)',
         count(*)::text
    -- quieta: en QBO solo apunta asientos de banco el agente, y el ejercicio 2026 no le deja validar (falta lo anterior)
    from public.journal_entry e where e.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and e.source_type = 'bank'
  union all
  select 0, 'QBO · eslabones rotos de la cadena del diario',
         public._conta_cadena_rota('58e574ec-012a-4483-9f5b-3501cc023ba4')::text
    -- quieta: la cadena de QBO solo crece al validar, y nadie valida en QBO durante el ensayo
  union all
  select 1, 'QBO · subcuenta ' || c.code || ' · apuntes de Sumied: filas · saldo',
         (select count(l.id) || ' · ' || to_char(coalesce(sum(coalesce(l.debit, 0) - coalesce(l.credit, 0)), 0), 'FM9999999990.00')
            from public.journal_line l join public.journal_entry e on e.id = l.entry_id join public.company_account ca on ca.id = l.company_account_id
           where ca.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and ca.code = c.code and e.source_type <> 'migrated')
    -- quieta: en las 5720 de QBO solo apunta el agente de Bancos, y el ejercicio 2026 no le deja validar
    from (values ('57200000'), ('57200001'), ('57200002'), ('57200003')) c(code)
  union all
  select 1, 'QBO · subcuenta ' || c.code || ' · traídos de ERP10: filas · saldo',
         (select count(l.id) || ' · ' || to_char(coalesce(sum(coalesce(l.debit, 0) - coalesce(l.credit, 0)), 0), 'FM9999999990.00')
            from public.journal_line l join public.journal_entry e on e.id = l.entry_id join public.company_account ca on ca.id = l.company_account_id
           where ca.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and ca.code = c.code and e.source_type = 'migrated'
             and e.created_at < timestamptz '2026-11-29 22:00:00+01')
    from (values ('57200000'), ('57200001'), ('57200002'), ('57200003')) c(code)
  union all
  select 1, 'QBO · subcuenta 57200004 (apuntes de Sumied · traídos · saldo)',
         coalesce((select count(l.id) filter (where e.source_type <> 'migrated') || ' · ' || count(l.id) filter (where e.source_type = 'migrated') || ' · '
                          || to_char(coalesce(sum(coalesce(l.debit, 0) - coalesce(l.credit, 0)), 0), 'FM9999999990.00')
                     from public.company_account ca left join public.journal_line l on l.company_account_id = ca.id left join public.journal_entry e on e.id = l.entry_id
                    where ca.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and ca.code = '57200004' group by ca.id), 'no existe')
    -- quieta: la 57200004 solo la usa el agente de Bancos, y el ejercicio 2026 no le deja validar (la tanda la quita)
  union all
  select 2, 'QBO · cobros casados del K14: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', c.movement_id, c.estado, c.party_id, c.importe), ';' order by c.movement_id)), 12), 'ninguno')
    -- quieta: el motor del K14 solo escribe al leer un extracto, y nadie lee extractos de QBO durante el ensayo
    from public.conta_banco_cobro c where c.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4'
  union all
  select 2, 'las demás cuentas · movimientos del banco: filas · huella',
         count(*) || ' · ' || coalesce(left(md5(string_agg(concat_ws('|', m.id, m.amount, m.op_date, m.treasury_account_id, m.before_cutover), ';' order by m.id)), 12), 'ninguno')
    from public.bank_movement m where m.company_id <> '58e574ec-012a-4483-9f5b-3501cc023ba4' and m.created_at < timestamptz '2026-11-26 14:00:00+01'
) t order by o, clave;
