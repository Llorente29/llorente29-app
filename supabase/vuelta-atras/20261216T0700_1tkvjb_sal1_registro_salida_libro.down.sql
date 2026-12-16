-- Vuelta atrás del SAL1 (registro de la salida a ERP10 del libro de ingresos): solo quita lo que añadió (dos funciones y dos
-- tablas, con lo que se haya apuntado en ellas). Nada de lo que existía cambia.
drop function if exists public.conta_erp10_libro_retirar(uuid, text, text);
drop function if exists public.conta_erp10_libro_apuntar(uuid, date, text, jsonb, jsonb, text);
drop table if exists public.conta_erp10_libro_salida_factura;
drop table if exists public.conta_erp10_libro_salida;
