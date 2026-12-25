-- scripts/conta/produccion/cuentas/doc4t-papel-a-su-compra.sql
--
-- QBO y Anny · DOC4T, octubre de Drive y el documento de 32 compras del 4T · LO QUE CUENTA LA TANDA (1100), antes y después. SOLO LEE. Sin QBO
-- (staging), 0. Sin identificadores: el respaldo de la tanda dice qué filas son (el repositorio es público).
--   1. Las carpetas de QBO y Anny que se leen desde el 01/10 (medido 25/12: 0 → 2).
--   2. Los ficheros de Drive de QBO y Anny con fecha del 4T apartados solo por la fecha (medido 25/12: 46 → 0).
--   3. Las compras del 4T de QBO ya contabilizadas y sin documento (medido 25/12: 45 → 14).
select clave, valor from (
  -- quieta: la fecha de una carpeta solo la cambia una persona o una tanda
  select 1 o, 'QBO y Anny: carpetas de Drive que se leen desde el 01/10' clave, count(*)::text valor
    from public.conta_drive_carpeta where company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and activa and desde = date '2026-10-01'
  union all
  -- quieta: solo se aparta por la fecha lo anterior a la de la carpeta
  select 2, 'QBO y Anny: ficheros del 4T apartados por su fecha', count(*)::text
    from public.conta_drive_fichero f
    join public.document_inbox i on i.id = f.inbox_id
    join public.goods_receipt_ai_session s on s.id = i.ai_session_id
   where f.company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and f.estado = 'fuera'
     and s.validation -> 'factura' -> 'factura' ->> 'fecha' between '2026-10-01' and '2026-12-31'
  union all
  -- quieta: las compras de octubre y noviembre traídas de Cegid ya están todas
  select 3, 'QBO: compras del 4T contabilizadas y sin documento', count(*)::text
    from public.supplier_invoice
   where company_id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and status not in ('anulada', 'descartada') and invoice_date >= date '2026-10-01'
     and journal_entry_id is not null and raw_document_url is null
) x order by o;
