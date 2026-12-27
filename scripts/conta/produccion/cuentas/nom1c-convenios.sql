-- scripts/conta/produccion/cuentas/nom1c-convenios.sql
--
-- NOM1c · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. Las filas que trajo Cegid no se tocan; las versiones las crea la tanda y las quita la vuelta atrás.
select 'convenios de Cegid' as clave, concat_ws(' ', count(*), md5(coalesce(string_agg(to_jsonb(c)::text, '|' order by c.id), ''))) as valor from public.lab_convenio c -- quieta: solo la escribe el volcado de un fichero de Cegid
union all
select 'filas de las tablas de Cegid', concat_ws(' ', count(*), md5(coalesce(string_agg(to_jsonb(t)::text, '|' order by t.id), ''))) from public.lab_convenio_tabla t -- quieta: solo la escribe el volcado de un fichero de Cegid
union all
select 'versiones de convenio', case when to_regclass('public.lab_convenio_version') is null then 'no están'
         else (xpath('/row/n/text()', query_to_xml('select string_agg(estado || '' '' || origen || '' '' || n, '', '' order by estado, origen) as n from (select estado, origen, count(*) as n from public.lab_convenio_version group by 1, 2) x', false, true, '')))[1]::text end -- quieta: la crea la tanda y nadie la escribe aún
union all
-- Lo que leen la ficha y el alta tiene que ser lo mismo que leían: en los dos sentidos, ninguna fila distinta.
select 'filas distintas entre lo que se lee ahora y lo de Cegid', case when to_regclass('public.lab_convenio_vigente') is null then 'no está'
         else (xpath('/row/n/text()', query_to_xml('with v as (select account_id, convenio_codigo, categoria, categoria_nombre, concepto_codigo, concepto_nombre, importe, modo_pago from public.lab_convenio_vigente),
           t as (select account_id, convenio_codigo, categoria, categoria_nombre, concepto_codigo, concepto_nombre, importe, modo_pago from public.lab_convenio_tabla)
           select (select count(*) from (select * from v except all select * from t) a) + (select count(*) from (select * from t except all select * from v) b) as n', false, true, '')))[1]::text end -- quieta: sale de las de arriba
order by 1;
