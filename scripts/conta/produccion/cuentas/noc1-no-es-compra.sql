-- scripts/conta/produccion/cuentas/noc1-no-es-compra.sql
--
-- NOC1 · lo que no es una compra de la empresa y las fichas de QBO · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Empresas con el guardado solo encendido.
--   1. Por revisar (la tanda no aparta ninguna: lo hace la pasada siguiente).
--   2. De esas, las que apartará la pasada siguiente, por empresa de QBO y las demás (antes de la tanda no existe la regla).
--   3. De esas, las que se quedan a la vista diciendo que falta su factura.
--   4. Documentos de QBO con lo que son dicho en su lectura (0 → 11).
--   5. Proveedores de los 5 de QBO con su cuenta de gasto (0 → 5).
--   6. La ficha de proveedor de QBO, con su razón social.
--   7. Facturas recibidas con asiento en QBO: la tanda no apunta ninguna.
with por as materialized (
  select v.id, v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' qbo, v.reading -> 'factura' ->> 'queEs' que from public.supplier_invoice v join public.company_purchase_setting p on p.company_id = v.company_id and p.post_safe_invoices
   where v.status = 'en_revision' and v.discarded_at is null and v.created_at < timestamptz '2026-12-24 18:00:00+00'
), regla as materialized (
  -- La función nace con la tanda: antes no se puede preguntar.
  select case when to_regprocedure('public._conta_no_es_compra(uuid)') is null then null else query_to_xml(
    $q$select count(*) filter (where qbo and (r ->> 'apartar')::boolean) a, count(*) filter (where not qbo and (r ->> 'apartar')::boolean) b, count(*) filter (where (r ->> 'falta')::boolean) c from (
         select v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' qbo, public._conta_no_es_compra(v.id) r from public.supplier_invoice v join public.company_purchase_setting p on p.company_id = v.company_id and p.post_safe_invoices
          where v.status = 'en_revision' and v.discarded_at is null and v.created_at < timestamptz '2026-12-24 18:00:00+00') t$q$, false, true, '') end x
)
select clave, valor from (
  -- quieta: corte fijo por el día en que entraron
  select 1 o, 'Por revisar' clave, (select count(*) from por)::text valor
  union all
  -- quieta: corte fijo por el día en que entraron
  select 2, 'De esas, las apartará la pasada siguiente', (select coalesce('QBO ' || (xpath('//a/text()', x))[1]::text || ' · las demás ' || (xpath('//b/text()', x))[1]::text, 'sin la regla') from regla)
  union all
  -- quieta: corte fijo por el día en que entraron
  select 3, 'De esas, a la vista porque falta su factura', (select coalesce((xpath('//c/text()', x))[1]::text, 'sin la regla') from regla)
  union all
  -- quieta: corte fijo por el día en que entraron
  select 4, 'QBO, con lo que son dicho en su lectura', (select count(*) from por where qbo and que <> 'factura')::text
  union all
  -- quieta: cinco fichas por su id
  select 5, 'De los 5 proveedores de QBO, con cuenta de gasto', (select count(*) from public.company_account_link k where k.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and k.entity = 'supplier' and k.role = 'gasto'
     and k.entity_id in ('cd2ed33c-1aec-4668-a51c-75f616340523', '92fe5bb5-baaa-42b2-a1b2-fdf8582d9a42', '36ef8b84-7564-4a6b-a0fa-18f808c33090', 'a3bf0b03-7fa5-4145-bc92-0432fc974f80', 'b09f3eb2-ff9e-4072-b8d5-80f9c95790b5'))::text
  union all
  -- quieta: una ficha por su id
  select 6, 'La ficha de proveedor de QBO lleva su razón social', (select case when s.legal_name = s.name then 'sí' else 'no' end from public.supplier s where s.id = '46712468-9f72-4f1d-bb15-dacf09f35751')
  union all
  -- quieta: corte fijo por el día en que entraron
  select 7, 'Recibidas de QBO con asiento', (select count(*) from public.supplier_invoice v where v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and v.journal_entry_id is not null and v.created_at < timestamptz '2026-12-24 18:00:00+00')::text
) t order by o;
