-- scripts/conta/produccion/cuentas/a24-tipo-de-gasto-traido.sql
-- A24 (0200 y 0210) · LO QUE CUENTA LA TANDA. SOLO LEE. Lo que pone en QBO (la subcuenta y el tipo de gasto de lo traído),
-- que las 13 recibidas subidas el 04/12 dejan de esperar por eso (queda 1: BRASARGENTOS, sin historia) y que no toca lo
-- que ya había.
select clave, valor from (
  -- quieta: en QBO las subcuentas de gasto de los proveedores solo las pone esta tanda (hoy no hay ninguna)
  select 1 o, 'Subcuentas de gasto de proveedores en QBO' clave,
         (select count(*)::text from public.company_account_link
           where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and entity = 'supplier' and role = 'gasto') valor
  union all
  -- quieta: el tipo de gasto de las fichas de la cuenta de QBO solo lo pone esta tanda (hoy ninguna lo tiene)
  select 2, 'Fichas de la cuenta de QBO con tipo de gasto',
         (select count(*)::text from public.supplier where account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and expense_category_id is not null)
  union all
  select 3, 'Recibidas de QBO en revisión (subidas antes del 04/12 21:00 UTC) sin subcuenta de gasto en su proveedor',
         (select count(*)::text from public.supplier_invoice i
           where i.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and i.source = 'ocr' and i.status = 'en_revision'
             and i.created_at < timestamptz '2026-12-04 21:00:00+00'
             and not exists (select 1 from public.company_account_link k where k.company_id = i.company_id and k.entity = 'supplier'
                                                                         and k.entity_id = i.supplier_id::text and k.role = 'gasto'))
  union all
  select 4, 'Subcuentas de gasto de proveedores de antes del 04/12 21:00 UTC (todas las empresas)',
         (select count(*)::text from public.company_account_link
           where entity = 'supplier' and role = 'gasto' and created_at < timestamptz '2026-12-04 21:00:00+00')
  union all
  -- quieta: solo las crea esta tanda
  select 5, 'Tablas de la A24 (de 2)',
         ((to_regclass('public.conta_gasto_traido') is not null)::int + (to_regclass('public.conta_gasto_traido_vez') is not null)::int)::text
  union all
  select 6, 'Disparador de la A24 en las cargas',
         case when exists (select 1 from pg_trigger where tgname = 'a24_gasto_traido_al_dar_por_buena') then 'está' else 'no está' end
) q order by o;
