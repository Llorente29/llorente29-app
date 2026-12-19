-- scripts/conta/produccion/cuentas/claude-project-thread-fdq3j0.sql
--
-- EXI1 · 1910 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 1910 solo añade una tabla y una función nuevas: no se mueve nada.
-- Se mide, por cuenta (regla 9), lo que está al lado: la amortización tecleada del año, que es la tabla gemela.
select 'cuenta ' || account_id || ' · amortizaciones tecleadas' as clave, count(*)::text as valor
  from public.conta_estimacion_amortizacion  -- quieta: solo la teclea un administrador en Ajustes del 130, no la escribe ningún proceso solo
  group by account_id order by 1;
