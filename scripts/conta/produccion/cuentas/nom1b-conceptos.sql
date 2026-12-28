-- scripts/conta/produccion/cuentas/nom1b-conceptos.sql
--
-- NOM1b · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. Las tablas nuevas pueden no estar todavía: se miran por su nombre.
-- Los conceptos traídos de Cegid (lab_concepto) y las reglas de antes no se tocan: por eso se cuentan con su huella.
select 'lab_regla · límites exentos y atrasos' as clave, count(*)::text as valor
  from public.lab_regla r where r.clave like 'exento\_%' or r.clave = 'retencion_atrasos' -- quieta: solo se escribe por migración
union all
select 'lab_regla · las de antes', count(*) || ' · ' || sum(r.valor)
  from public.lab_regla r where r.clave not like 'exento\_%' and r.clave <> 'retencion_atrasos' -- quieta: solo se escribe por migración
union all
select 'lab_concepto · traídos de Cegid', count(*) || ' · ' || md5(string_agg(concat_ws('|', k.account_id, k.codigo, k.nombre, k.tipo, k.codigo_red), ',' order by k.account_id, k.codigo))
  from public.lab_concepto k -- quieta: solo se escribe al traer un lote
union all
select 'conceptos · ' || t.nombre, case when to_regclass('public.' || t.nombre) is null then 'no está'
         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.' || t.nombre, false, true, '')))[1]::text end
  from (values ('lab_concepto_base'), ('lab_concepto_version')) t(nombre) -- quieta: las crea la tanda y nadie las escribe aún (sin pantalla)
order by 1;
