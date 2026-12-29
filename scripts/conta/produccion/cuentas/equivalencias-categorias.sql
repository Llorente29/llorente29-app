-- scripts/conta/produccion/cuentas/equivalencias-categorias.sql
--
-- LO QUE CUENTA LA TANDA de las equivalencias de categorías, antes y después de deshacerla. SOLO LEE. Sin parejas guardadas, lo que rige de cada convenio es lo mismo.
select 'versiones e importes' as clave, concat_ws(' ', (select count(*) from public.lab_convenio_version), (select count(*) from public.lab_convenio_importe)) as valor -- quieta: solo la escriben el volcado de Cegid y la pantalla de Convenios
union all
select 'lo que rige hoy', concat_ws(' ', count(*), md5(coalesce(string_agg(concat_ws('|', account_id, convenio_codigo, categoria, categoria_nombre, concepto_codigo, importe, modo_pago), '#' order by account_id, convenio_codigo, categoria, concepto_codigo), ''))) from public.lab_convenio_vigente -- quieta: sale de las de arriba
union all
select 'parejas', case when to_regclass('public.lab_convenio_equivalencia') is null then 'no están'
         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.lab_convenio_equivalencia', false, true, '')))[1]::text end -- quieta: la crea la tanda y nadie la escribe aún
order by 1;
