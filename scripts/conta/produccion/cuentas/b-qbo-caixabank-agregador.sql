-- scripts/conta/produccion/cuentas/b-qbo-caixabank-agregador.sql
-- B·QBO (1100) · LO QUE CUENTA LA TANDA. SOLO LEE. La columna read_from, las conexiones encendidas y apagadas, la de
-- QBO Integrity y que no se toca ni un movimiento ni un extracto de Foodint ni de QBO (los de antes del 06/12 a las
-- 09:00 UTC: la lectura de la noche puede meter más a mitad del ensayo).
select clave, valor from (
  select 1 o, 'Columna read_from' clave,
         (select count(*)::text from information_schema.columns where table_schema = 'public' and table_name = 'bank_aggregator_connection' and column_name = 'read_from') valor
  union all
  select 2, 'Conexiones encendidas', (select count(*)::text from public.bank_aggregator_connection where enabled
    -- quieta: bank_aggregator_connection solo la escribe una migración; la noche toca last_run_at y last_error, que no se cuentan
  )
  union all
  select 3, 'Conexiones apagadas', (select count(*)::text from public.bank_aggregator_connection where not enabled
    -- quieta: bank_aggregator_connection solo la escribe una migración; la noche toca last_run_at y last_error, que no se cuentan
  )
  union all
  select 4, 'Foodint · encendida', coalesce((select enabled::text from public.bank_aggregator_connection where id = '43980b99-55b8-4cc1-bf29-fd7009bebaf9'
    -- quieta: bank_aggregator_connection solo la escribe una migración; la noche toca last_run_at y last_error, que no se cuentan
  ), 'no está')
  union all
  select 5, 'QBO Integrity · conexión (banco · secreto · encendida)',
         coalesce((select bank_name || ' · ' || secret_name || ' · ' || enabled::text from public.bank_aggregator_connection
                    where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and provider = 'open-banking-io'
    -- quieta: bank_aggregator_connection solo la escribe una migración; la noche toca last_run_at y last_error, que no se cuentan
                  ), 'no está')
  union all
  select 6, 'Foodint · movimientos del banco (hasta el 06/12 09:00 UTC)', (select count(*)::text from public.bank_movement
     where company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and created_at < timestamptz '2026-12-06 09:00:00+00')
  union all
  select 7, 'Foodint · extractos (hasta el 06/12 09:00 UTC)', (select count(*)::text from public.bank_statement s join public.treasury_account t on t.id = s.treasury_account_id
     where t.company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9' and s.imported_at < timestamptz '2026-12-06 09:00:00+00')
  union all
  select 8, 'QBO · CaixaBank · movimientos (hasta el 06/12 09:00 UTC)', (select count(*)::text from public.bank_movement
     where treasury_account_id = '0094f430-89a8-45b4-b115-bbae8f4cbda1' and created_at < timestamptz '2026-12-06 09:00:00+00')
  union all
  select 9, 'QBO · CaixaBank · extractos (hasta el 06/12 09:00 UTC)', (select count(*)::text from public.bank_statement
     where treasury_account_id = '0094f430-89a8-45b4-b115-bbae8f4cbda1' and imported_at < timestamptz '2026-12-06 09:00:00+00')
) x order by o;
