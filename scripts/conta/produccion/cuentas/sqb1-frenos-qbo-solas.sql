-- scripts/conta/produccion/cuentas/sqb1-frenos-qbo-solas.sql
--
-- SQB1 · los frenos del guardado solo de QBO · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
--   1. Facturas leídas de una sociedad con salida a Cegid, por revisar, que se contabilizarían solas al encenderlo (4 antes: OpenAI, Rituals y los abonos de Shine y DEH; 0 después).
--   2. Las mismas en las sociedades sin salida a Cegid: la tanda no las cambia.
--   3. Facturas contabilizadas solas en sociedades con salida a Cegid: 0, la tanda no apunta ninguna.
with por as materialized (
  select v.id, exists (select 1 from public.conta_erp10_salida_empresa z where z.company_id = v.company_id and z.encendida) cegid, public._conta_factura_segura(v.id) r
    from public.supplier_invoice v
   where v.source = 'ocr' and v.status = 'en_revision' and v.discarded_at is null and v.created_at < timestamptz '2026-12-24 14:00:00+00' and v.company_id is not null
     and v.reading_confidence = 'seguro' and not public._conta_303_estimacion(v.company_id)
)
select clave, valor from (
  -- quieta: corte fijo por el día en que entraron
  select 1 o, 'Con Cegid, por revisar, que se contabilizarían solas' clave, (select count(*) from por where cegid and (r ->> 'seguro')::boolean)::text valor
  union all
  -- quieta: corte fijo por el día en que entraron
  select 2, 'Sin Cegid, por revisar, que se contabilizarían solas', (select count(*) from por where not cegid and (r ->> 'seguro')::boolean)::text
  union all
  -- quieta: corte fijo por el día en que entraron
  select 3, 'Con Cegid, ya contabilizadas solas', (select count(*) from public.supplier_invoice_auto a join public.conta_erp10_salida_empresa z on z.company_id = a.company_id and z.encendida
     where a.estado = 'apuntada' and a.regla = 'factura' and a.at < timestamptz '2026-12-24 14:00:00+00')::text
) x order by o;
