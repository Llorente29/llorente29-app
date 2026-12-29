-- scripts/conta/produccion/cuentas/lab3f-cuenta-propia.sql
--
-- LAB3f · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. La tanda no escribe ninguna fila.
select 'empresas en la actualización con Cegid' as clave, count(*)::text as valor from public.lab_cegid_empresa -- quieta: solo cambia al pedir otra vuelta
order by 1;
