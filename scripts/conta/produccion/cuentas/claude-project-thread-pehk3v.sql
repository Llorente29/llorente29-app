-- scripts/conta/produccion/cuentas/claude-project-thread-pehk3v.sql
--
-- ALT7a · Alta en bloque (1850) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 1850 solo añade (una columna nullable, tres tablas vacías y nueve funciones): no se mueve ninguna fila. Se cuentan, por cuenta
-- (regla 9), las salidas a ERP10 y cuántas están encendidas (no deben cambiar), y el total de la base de conexiones de ERP10.
select clave, valor from (
  select 1 o, 'cuenta ' || s.account_id || ' · salidas a ERP10 (total · encendidas)' clave, count(*)::text || ' · ' || count(*) filter (where s.encendida)::text valor
    from public.conta_erp10_salida_empresa s group by s.account_id
  union all
  select 2, 'todas las cuentas · documentos traídos de ERP10 (conta_estimacion_erp10)', count(*)::text from public.conta_estimacion_erp10
) x order by o, clave;
