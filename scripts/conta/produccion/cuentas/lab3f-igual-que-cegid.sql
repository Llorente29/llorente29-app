-- scripts/conta/produccion/cuentas/lab3f-igual-que-cegid.sql
--
-- LAB3f · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. La tanda no cambia ninguna fila.
select 'trabajadores traídos de Cegid' as clave, count(*)::text as valor from public.lab_persona where codigo_cegid is not null  -- quieta: solo cambia con «Actualizar con Cegid», a las 7:00 o con el botón
union all select 'contratos de trabajadores', count(*)::text from public.lab_contrato  -- quieta: solo cambia con «Actualizar con Cegid» o al guardar una ficha
union all select 'empresas en la actualización con Cegid', count(*)::text from public.lab_cegid_empresa  -- quieta: solo cambia al pedir una vuelta, a las 7:00 o con el botón
order by 1;
