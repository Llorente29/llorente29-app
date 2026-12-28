-- scripts/conta/produccion/cuentas/lab-datos-empresa.sql
--
-- LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. Las tablas nuevas pueden no estar todavía: se miran por su nombre.
select 'datos laborales · ' || t.nombre as clave, case when to_regclass('public.' || t.nombre) is null then 'no está'
         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.' || t.nombre, false, true, '')))[1]::text end as valor
  from (values ('lab_empresa'), ('lab_cuenta_cotizacion'), ('lab_centro')) t(nombre) -- quieta: las crea la tanda y nadie las escribe hasta publicar la pantalla
order by 1;
