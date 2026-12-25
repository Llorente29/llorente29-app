-- scripts/conta/produccion/cuentas/rev2-nuevos-y-tickets.sql
--
-- REV2 · las facturas de proveedor nuevo y los tickets · LO QUE CUENTA LA TANDA (20261225T0030), antes y después. SOLO LEE. Autónomos con el guardado solo encendido.
--   1. Leídas y por revisar que la regla da por seguras (sube: las guardará la pasada siguiente).
--   2. De esas, las que siguen necesitando a una persona (baja lo que sube la 1).
--   3. Por qué esperan esas (los motivos de la regla, sin nombres).
--   4. Sin el N.I.F. del cliente y guardadas solas deduciendo su IVA (8 el 24/12 → 1: la que lleva el nombre de otro, que se dice aparte).
--   5. IVA de recibidas de este trimestre que va al gasto porque es un ticket (0 → el de las corregidas).
--   6. Recibidas autoliquidadas de un proveedor de la UE que siguen así (baja solo por los tickets de la UE corregidos).
--   7. Facturas de este trimestre guardadas dos veces en los libros de un cliente (la tanda no puede cambiarla).
with por as materialized (
  select v.id, public._conta_estimacion_recibida_segura(v.id) r
    from public.supplier_invoice v join public.company_purchase_setting p on p.company_id = v.company_id and p.post_safe_invoices
   where v.source = 'ocr' and v.status = 'en_revision' and v.discarded_at is null and v.created_at < timestamptz '2026-12-24 13:00:00+00' and public._conta_303_estimacion(v.company_id)
     and not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
), solas as materialized (
  select v.id, v.tax_total, v.vat_non_deductible, v.vat_non_deductible_reason, v.vat_operation, public._conta_de_quien(v.id) ->> 'caso' caso
    from public.supplier_invoice_auto a join public.supplier_invoice v on v.id = a.invoice_id
   where a.estado = 'apuntada' and a.regla = 'estimacion' and v.discarded_at is null and v.invoice_date >= date '2026-10-01' and v.created_at < timestamptz '2026-12-24 13:00:00+00'
     and not exists (select 1 from public.conta_emitida_a_cliente e where e.recibida_id = v.id)
)
select clave, valor from (
  -- quieta: corte fijo por el día en que entraron
  select 1 o, 'Por revisar, seguras para guardarse solas' clave, (select count(*) from por where (r ->> 'segura')::boolean)::text valor
  union all
  -- quieta: corte fijo por el día en que entraron
  select 2, 'Por revisar, que esperan a una persona', (select count(*) from por where not (r ->> 'segura')::boolean)::text
  union all
  -- quieta: corte fijo por el día en que entraron
  select 3, 'Por qué esperan', (select coalesce(string_agg(n || ' × ' || m, ' · ' order by n desc, m), 'ninguna') from (select r ->> 'motivo' m, count(*) n from por where not (r ->> 'segura')::boolean group by 1) t)
  union all
  -- quieta: corte fijo por el día en que entraron
  select 4, 'Guardadas solas sin el N.I.F. del cliente y deduciendo su IVA', (select count(*) from solas where caso = 'sin_leer' and not coalesce(vat_non_deductible, false))::text
  union all
  -- quieta: corte fijo por el día en que entraron
  select 5, 'IVA de tickets guardados solos que va al gasto', (select coalesce(sum(tax_total), 0)::numeric(14,2) from solas where vat_non_deductible and vat_non_deductible_reason = 'ticket_sin_nif')::text
  union all
  -- quieta: corte fijo por el día en que entraron
  select 6, 'Guardadas solas y autoliquidadas (UE)', (select count(*) from solas where vat_operation = 'intra_servicios')::text
  union all
  -- quieta: corte fijo por el día en que entraron
  select 7, 'Guardadas dos veces en los libros', (select count(*) from (select 1 from public.conta_estimacion_grupo g join public.supplier_invoice i on i.id = g.documento_id
     where g.documento = 'recibida' and i.invoice_date >= date '2026-10-01' and i.created_at < timestamptz '2026-12-24 13:00:00+00' and public.conta_clave_numero(i.invoice_number) is not null
     group by g.company_id, i.supplier_id, public.conta_clave_numero(i.invoice_number), round(i.grand_total, 2) having count(*) > 1) x)::text
) x order by o;
