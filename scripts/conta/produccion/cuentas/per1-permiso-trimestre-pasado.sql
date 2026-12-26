-- scripts/conta/produccion/cuentas/per1-permiso-trimestre-pasado.sql
--
-- PER1 (T0900 y T0910) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La T0900 añade una tabla y cambia en caliente cinco funciones (misma firma); la T0910 pone dos permisos. Ninguna factura entra en la tanda.
select clave, valor from (
  select 1 o, 'los dos autónomos · emitidas en Sumied del 3T de 2025 y del 2T de 2026' clave, count(*)::text valor
    from public.conta_estimacion_emitida e -- quieta: de esos trimestres no entra nada sin el permiso, y con él lo mete la traída sola, no la tanda
   where (e.company_id = '1f5ee5d6-0638-4b8c-9517-da64948dfed5' and e.fecha between '2025-07-01' and '2025-09-30')
      or (e.company_id = '2de41f64-e423-4efb-9ec8-b1537c47a732' and e.fecha between '2026-04-01' and '2026-06-30')
  union all
  select 2, 'todas las cuentas · recibidas de ERP10 de tipo 8 u 11', count(*)::text from public.conta_estimacion_erp10_tipo where tipo_factura in (8, 11) and medido_en < timestamptz '2026-12-26 07:00+00'
  union all
  select 3, 'todas las cuentas · las cinco funciones que cambian, una de cada', count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_erp10_traida_libros_reservar', 'conta_erp10_traida_libros_meter', '_conta_traida_libros_mal_casado', 'conta_erp10_traida_libros_acabar', 'conta_impuesto_303_apuntes')
) t order by o, clave;
