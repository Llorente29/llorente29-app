-- scripts/conta/produccion/cuentas/b-tarjetas-y-anny-agregador.sql
-- B·Tarjetas (1110) · LO QUE CUENTA LA TANDA. SOLO LEE. La columna card_last4, bank_agregador_apuntar, la conexión de
-- Anny, la tarjeta de QBO con su 57200001, y que no se toca ni un movimiento ni un extracto de QBO ni de Anny (los de
-- antes del 06/12 a las 12:00 UTC: la lectura de la noche puede meter más a mitad del ensayo).
select clave, valor from (
  select 1 o, 'Columna card_last4' clave,
         (select count(*)::text from information_schema.columns where table_schema = 'public' and table_name = 'treasury_account' and column_name = 'card_last4') valor
  union all
  select 2, 'bank_agregador_apuntar · huella',
         (select md5(pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname = 'bank_agregador_apuntar')
  union all
  select 3, 'Conexiones encendidas', (select count(*)::text from public.bank_aggregator_connection where enabled
    -- quieta: bank_aggregator_connection solo la escribe una migración; la noche toca last_run_at y last_error, que no se cuentan
  )
  union all
  select 4, 'Anny Zerpa · conexión (banco · secreto · encendida)',
         coalesce((select bank_name || ' · ' || secret_name || ' · ' || enabled::text from public.bank_aggregator_connection
                    where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and provider = 'open-banking-io'
    -- quieta: bank_aggregator_connection solo la escribe una migración; la noche toca last_run_at y last_error, que no se cuentan
                  ), 'no está')
  union all
  select 5, 'QBO · tarjetas', (select count(*)::text from public.treasury_account
     where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and kind = 'card'
    -- quieta: QBO no tiene ninguna tarjeta hoy; solo esta tanda (o una persona en Bancos, que avisa) la da de alta
  )
  union all
  select 6, 'QBO · 57200001 enlazada a', coalesce((select string_agg(coalesce(t.name, l.entity_id), ', ') from public.company_account_link l
     join public.company_account ca on ca.id = l.company_account_id left join public.treasury_account t on t.id::text = l.entity_id
     where ca.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and ca.code = '57200001' and l.entity = 'bank_account'
    -- quieta: el enlace de la 57200001 solo lo escribe esta tanda (o una persona al dar de alta un banco)
  ), 'nada')
  union all
  select 7, 'QBO · CaixaBank · movimientos (hasta el 06/12 12:00 UTC)', (select count(*)::text from public.bank_movement
     where treasury_account_id = '0094f430-89a8-45b4-b115-bbae8f4cbda1' and created_at < timestamptz '2026-12-06 12:00:00+00')
  union all
  select 8, 'Anny · CaixaBank · movimientos (hasta el 06/12 12:00 UTC)', (select count(*)::text from public.bank_movement
     where treasury_account_id = '52cff7d8-688b-4d74-8560-8be81935b402' and created_at < timestamptz '2026-12-06 12:00:00+00')
  union all
  select 9, 'Anny · CaixaBank · extractos (hasta el 06/12 12:00 UTC)', (select count(*)::text from public.bank_statement
     where treasury_account_id = '52cff7d8-688b-4d74-8560-8be81935b402' and imported_at < timestamptz '2026-12-06 12:00:00+00')
) x order by o;
