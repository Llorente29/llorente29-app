-- scripts/conta/produccion/cuentas/pdf-compras-w8i3b8.sql · PAP2: el PDF de las compras en ERP10. Solo cuenta, y no escribe.
-- quieta: mira la definición de la función, no filas; solo la cambia esta tanda.
select 'la lista de PDF por reponer mira las compras (0 no, 1 sí)' as que, count(*)::text as valor
  from pg_proc p where p.oid = 'public.conta_erp10_pdf_pendientes(integer)'::regprocedure and p.prosrc like '%journal_entry_document%';
