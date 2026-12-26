-- scripts/conta/produccion/cuentas/pdf-dias-w8i3b8.sql · PAP3: los PDF de los días de caja y de Just Eat. Solo cuenta, y no escribe.
-- quieta: mira la definición de las funciones, no filas; solo las cambia esta tanda.
select 'la lista de PDF por reponer mira los días de caja (0 no, 1 sí)' as que, count(*)::text as valor
  from pg_proc p where p.oid = 'public.conta_erp10_pdf_pendientes(integer)'::regprocedure and p.prosrc like '%resumen_ventas%'
union all
select 'la lista de facturas de Just Eat sin PDF mira la liquidación (0 no, 1 sí)', count(*)::text
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = '_conta_correo_papeles_que_faltan';
