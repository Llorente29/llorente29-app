-- scripts/conta/produccion/cuentas/lab3f-actualizar-cegid.sql
--
-- LAB3f · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. La tanda no escribe ninguna fila.
select 'listados de Cegid traídos' as clave, count(*)::text as valor from public.lab_import_lote where estado = 'aplicado' -- quieta: solo los trae una persona del despacho
union all
select 'personas con código de Cegid', count(*)::text from public.lab_persona where codigo_cegid is not null -- quieta: solo entran con un listado traído
order by 1;
