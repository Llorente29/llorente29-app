-- scripts/conta/produccion/cuentas/rev1-las-que-ya-son-seguras.sql
--
-- REV1 · las facturas leídas que no necesitan a nadie · LO QUE CUENTA LA TANDA (2330), antes y después. SOLO LEE.
--   1. Autónomos con el guardado solo encendido: leídas y por revisar que la regla da por seguras (0 → las que guardará la pasada siguiente; unas 16).
--   2. De esas, las que siguen necesitando a una persona (baja lo que sube la 1).
--   3. Las que ya están en los libros y siguen por revisar (2 el 24/12; las cierra la pasada siguiente, no la tanda).
--   4. Facturas de este trimestre guardadas dos veces en los libros de un cliente: el mismo proveedor, número y total (la tanda no puede cambiarla).
with por as materialized (
  select v.id, public._conta_estimacion_recibida_segura(v.id) r, exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id) en_libros
    from public.supplier_invoice v join public.company_purchase_setting p on p.company_id = v.company_id and p.post_safe_invoices
   where v.source = 'ocr' and v.status = 'en_revision' and v.discarded_at is null and v.created_at < timestamptz '2026-12-24 13:00:00+00' and public._conta_303_estimacion(v.company_id)
)
select clave, valor from (
  -- quieta: corte fijo por el día en que entraron
  select 1 o, 'Por revisar, seguras para guardarse solas' clave, (select count(*) from por where not en_libros and (r ->> 'segura')::boolean)::text valor
  union all
  -- quieta: corte fijo por el día en que entraron
  select 2, 'Por revisar, que esperan a una persona', (select count(*) from por where not en_libros and not (r ->> 'segura')::boolean)::text
  union all
  -- quieta: corte fijo por el día en que entraron
  select 3, 'Ya en los libros y aún por revisar', (select count(*) from por where en_libros)::text
  union all
  -- quieta: corte fijo por el día en que entraron
  select 4, 'Guardadas dos veces en los libros', (select count(*) from (select 1 from public.conta_estimacion_grupo g join public.supplier_invoice i on i.id = g.documento_id
     where g.documento = 'recibida' and i.invoice_date >= date '2026-10-01' and i.created_at < timestamptz '2026-12-24 13:00:00+00' and public.conta_clave_numero(i.invoice_number) is not null
     group by g.company_id, i.supplier_id, public.conta_clave_numero(i.invoice_number), round(i.grand_total, 2) having count(*) > 1) x)::text
) x order by o;
