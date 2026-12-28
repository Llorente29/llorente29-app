-- scripts/conta/produccion/cuentas/lab3g-nominas-cegid.sql
--
-- LAB3g · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. La tanda no escribe ninguna fila.
select 'nóminas traídas en un paquete de Cegid' as clave, count(*)::text as valor from public.lab_import_fila where hoja = 'nominas' -- quieta: solo entran subiendo un paquete a mano
union all
select 'meses de nóminas de Sumied', count(*)::text from public.nom_mes -- quieta: los calcula una persona del despacho
order by 1;
