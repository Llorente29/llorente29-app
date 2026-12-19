-- scripts/conta/produccion/cuentas/claude-project-thread-fdq3j0.sql
--
-- EXI1 · 1910 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1910 solo añade una tabla y una función nuevas: no se mueve nada.
-- Se mide lo que está al lado: las amortizaciones tecleadas del año (tabla gemela), en total de toda la base (de todas las cuentas, a
-- propósito: sale una fila aunque ninguna cuenta haya tecleado nada).
select 'todas las cuentas · amortizaciones tecleadas' as clave, count(*)::text as valor
  from public.conta_estimacion_amortizacion  -- quieta: solo la teclea un administrador en Ajustes del 130, no la escribe ningún proceso solo
;
