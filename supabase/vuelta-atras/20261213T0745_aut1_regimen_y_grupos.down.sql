-- AUT1 · vuelta atrás de 20261213T0745: quita lo que añade (las funciones, las tablas de otros ingresos/gastos y de grupos
-- por factura, el catálogo de grupos y las columnas de la actividad y del régimen). Todas las empresas vuelven a verse con
-- plan de cuentas y asientos, como antes del AUT1. Lo apuntado en otros ingresos/gastos y los grupos puestos a mano se pierden.
drop function if exists public.conta_otro_borrar(uuid, uuid);
drop function if exists public.conta_otro_guardar(uuid, text, uuid, date, uuid, jsonb, text, text, date, text, text);
drop function if exists public.conta_estimacion_grupo_poner(uuid, text, uuid, text, uuid, text);
drop function if exists public._conta_estimacion_empresa(uuid);
drop table if exists public.conta_otro_movimiento_linea;
drop table if exists public.conta_otro_movimiento;
drop table if exists public.conta_estimacion_grupo;
drop table if exists public.conta_grupo_estimacion;
alter table public.company_activity drop column if exists expense_group;
alter table public.company_activity drop column if exists income_group;
alter table public.company_activity drop column if exists vat_regime;
alter table public.company_activity drop column if exists erp10_number;
alter table public.company_tax_profile drop column if exists tax_regime;
