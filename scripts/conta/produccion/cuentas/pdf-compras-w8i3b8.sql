-- scripts/conta/produccion/cuentas/pdf-compras-w8i3b8.sql · PAP2: el PDF de las compras en ERP10. Solo cuenta, y no escribe.
select 'compras en ERP10 con su PDF por reponer (hasta 20)' as que, count(*)::text as valor
  from public.conta_erp10_pdf_pendientes(20) p join public.conta_erp10_envio v on v.id = p.envio_id and v.clase = 'recibida'
union all
select 'emitidas por reponer (hasta 20)', count(*)::text from public.conta_erp10_pdf_pendientes(20) p join public.conta_erp10_envio v on v.id = p.envio_id and v.clase = 'emitida';
