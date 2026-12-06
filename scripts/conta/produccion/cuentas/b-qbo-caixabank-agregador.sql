-- scripts/conta/produccion/cuentas/b-qbo-caixabank-agregador.sql
-- B·QBO (1100) · LO QUE CUENTA LA TANDA. SOLO LEE. La columna read_from, las conexiones encendidas y apagadas, la de
-- QBO Integrity y que no se toca ni un movimiento ni un extracto de Foodint ni de QBO.
select clave, valor from (
  select 1 o, 'Columna read_from' clave,
         (select count(*)::text from information_schema.columns where table_schema = 'public' and table_name = 'bank_aggregator_connection' and column_name = 'read_from') valor
  union all
  select 2, 'Conexiones encendidas', (select count(*)::text from public.bank_aggregator_connection where enabled)
  union all
  select 3, 'Conexiones apagadas', (select count(*)::text from public.bank_aggregator_connection where not enabled)
  union all
  select 4, 'Foodint · encendida', coalesce((select enabled::text from public.bank_aggregator_connection where id = '43980b99-55b8-4cc1-bf29-fd7009bebaf9'), 'no está')
  union all
  select 5, 'QBO Integrity · conexión (banco · secreto · encendida)',
         coalesce((select bank_name || ' · ' || secret_name || ' · ' || enabled::text from public.bank_aggregator_connection
                    where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and provider = 'open-banking-io'), 'no está')
  union all
  select 6, 'Foodint · movimientos del banco', (select count(*)::text from public.bank_movement where company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9')
  union all
  select 7, 'Foodint · extractos', (select count(*)::text from public.bank_statement s join public.treasury_account t on t.id = s.treasury_account_id
                                     where t.company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9')
  union all
  select 8, 'QBO · CaixaBank · movimientos', (select count(*)::text from public.bank_movement where treasury_account_id = '0094f430-89a8-45b4-b115-bbae8f4cbda1')
  union all
  select 9, 'QBO · CaixaBank · extractos', (select count(*)::text from public.bank_statement where treasury_account_id = '0094f430-89a8-45b4-b115-bbae8f4cbda1')
) x order by o;
