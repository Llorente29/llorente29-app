// src/modules/conta/erp10/libroIngresos.ts
//
// API1 (17/12) · La lógica pura del libro de ingresos (X39 · SAL1) vive ahora en supabase/functions/_shared/erp10LibroIngresos.ts,
// para que la lean igual el navegador (el Excel) y la función que manda las facturas por la API de ERP10. Aquí solo se reexporta.
export * from '../../../../supabase/functions/_shared/erp10LibroIngresos.ts'
