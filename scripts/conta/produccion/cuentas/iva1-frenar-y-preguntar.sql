-- scripts/conta/produccion/cuentas/iva1-frenar-y-preguntar.sql
--
-- IVA1 · el IVA dudoso, preguntado · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, solo números (el registro es público).
-- Con corte fijo: lo que entró antes del 26/12 a las 06:00. Empresas con «Apuntar solo lo seguro» encendido.
--   1. Por revisar: sociedades y autónomos.
--   2. De esas, las que tienen la pregunta del IVA (antes de la tanda no existe la regla), por lo que parecen.
--   3. De esas, las que hoy saldrían solas y se paran a preguntar: es lo que de verdad añade a «Por revisar».
--   4. Lo contabilizado solo entre el 26/11 y el 26/12, y cuántas habrían preguntado: el volumen de un mes.
--   5. QBO, por revisar, por motivos.
--   6. Asientos de facturas recibidas: la tanda no apunta ninguna.
with por as materialized (
  select v.id, public._conta_303_estimacion(v.company_id) auto, v.company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' qbo
    from public.supplier_invoice v join public.company_purchase_setting p on p.company_id = v.company_id and p.post_safe_invoices
   where v.status in ('en_revision', 'aprobada') and v.discarded_at is null and v.journal_entry_id is null and v.created_at < timestamptz '2026-12-26 06:00:00+00'
     and not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
     and not exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status = 'validado')
), regla as materialized (
  -- Las funciones nacen con la tanda: antes no se puede preguntar.
  select case when to_regprocedure('public._conta_iva_dudoso(uuid)') is null then null else query_to_xml(
    $q$with x as materialized (
         select public._conta_303_estimacion(v.company_id) auto, public._conta_iva_dudoso(v.id) ->> 'clase' clase, public._conta_factura_espera(v.id) ->> 'motivo' motivo,
                case when public._conta_303_estimacion(v.company_id) then public._conta_estimacion_recibida_segura(v.id) else public._conta_factura_segura(v.id) end s
           from public.supplier_invoice v join public.company_purchase_setting p on p.company_id = v.company_id and p.post_safe_invoices
          where v.status in ('en_revision', 'aprobada') and v.discarded_at is null and v.journal_entry_id is null and v.created_at < timestamptz '2026-12-26 06:00:00+00'
            and not exists (select 1 from public.conta_estimacion_grupo g where g.documento = 'recibida' and g.documento_id = v.id)
            and not exists (select 1 from public.journal_entry e where e.account_id = v.account_id and e.source_type = 'supplier_invoice' and e.source_id = v.id and e.status = 'validado'))
       select count(*) filter (where clase is not null) a,
              (select coalesce(string_agg(c.clase || ' ' || c.n, ', ' order by c.clase), 'ninguna') from (select clase, count(*) n from x where clase is not null group by 1) c) b,
              count(*) filter (where not auto and motivo like 'Falta decir si su IVA%' and coalesce((s ->> 'segura')::boolean, (s ->> 'seguro')::boolean, false)) c,
              count(*) filter (where auto and motivo like 'Falta decir si su IVA%' and coalesce((s ->> 'segura')::boolean, (s ->> 'seguro')::boolean, false)) d from x$q$, false, true, '') end x
), mes as materialized (
  select case when to_regprocedure('public._conta_iva_dudoso(uuid)') is null then null else query_to_xml(
    $q$with x as materialized (select public._conta_iva_dudoso(a.invoice_id) ->> 'clase' clase from public.supplier_invoice_auto a
          where a.estado = 'apuntada' and a.at >= timestamptz '2026-11-26 00:00:00+00' and a.at < timestamptz '2026-12-26 06:00:00+00')
       select coalesce(string_agg(clase || ' ' || n, ', ' order by clase), 'ninguna') a from (select clase, count(*) n from x where clase is not null group by 1) c$q$, false, true, '') end x
)
select clave, valor from (
  -- quieta: corte fijo por el día en que entraron
  select 1 o, 'Por revisar' clave, (select 'sociedades ' || count(*) filter (where not auto) || ' · autónomos ' || count(*) filter (where auto) from por) valor
  union all
  -- quieta: corte fijo por el día en que entraron
  select 2, 'De esas, con la pregunta del IVA', (select coalesce((xpath('//a/text()', x))[1]::text || ' (' || (xpath('//b/text()', x))[1]::text || ')', 'sin la regla') from regla)
  union all
  -- quieta: corte fijo por el día en que entraron
  select 3, 'De esas, iban a salir solas y se paran a preguntar', (select coalesce('sociedades ' || (xpath('//c/text()', x))[1]::text || ' · autónomos ' || (xpath('//d/text()', x))[1]::text, 'sin la regla') from regla)
  union all
  -- quieta: un mes cerrado, por el momento en que se apuntaron
  select 4, 'Apuntadas solas del 26/11 al 26/12', (select count(*) from public.supplier_invoice_auto a where a.estado = 'apuntada' and a.at >= timestamptz '2026-11-26 00:00:00+00' and a.at < timestamptz '2026-12-26 06:00:00+00')::text
  union all
  -- quieta: un mes cerrado, por el momento en que se apuntaron
  select 5, 'De esas, habrían preguntado', (select coalesce((xpath('//a/text()', x))[1]::text, 'sin la regla') from mes)
  union all
  -- quieta: corte fijo por el día en que entraron
  select 6, 'QBO, por revisar, por motivos', (select coalesce(string_agg(m || ' ' || n, ' · ' order by m), 'ninguna') from (
     select case when a.porque like 'Falta la cuenta de gasto%' then 'falta la cuenta de gasto' when a.porque like 'Falta la subcuenta%' then 'falta la subcuenta' when a.porque like '%primera vez%' then 'proveedor nuevo'
                 when a.porque like 'Falta la factura%' then 'falta la factura' when a.porque like '%Cegid%' then 'Cegid' when a.porque like 'La lectura dudó%' then 'la lectura dudó' when a.porque is null then 'sin mirar' else 'otros' end m, count(*) n
       from por left join public.supplier_invoice_auto a on a.invoice_id = por.id where por.qbo group by 1) t)
  union all
  -- quieta: corte fijo por el día en que se crearon
  select 7, 'Asientos validados de recibidas', (select count(*) from public.journal_entry e where e.source_type = 'supplier_invoice' and e.status = 'validado' and e.created_at < timestamptz '2026-12-26 06:00:00+00')::text
) t order by o;
