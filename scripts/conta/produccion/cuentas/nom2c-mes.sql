-- scripts/conta/produccion/cuentas/nom2c-mes.sql
--
-- NOM2c · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. Las tablas nuevas pueden no estar todavía: se miran por su nombre.
-- De lo que ya había solo se toca la lista de reglas de acceso, que gana una. Se cuenta con su huella.
select 'conta_acceso_regla · las de antes' as clave, count(*) || ' · ' || md5(string_agg(concat_ws('|', r.orden, r.tipo, r.patron, r.modulo, r.apartado, r.propia), ',' order by r.orden, r.tipo)) as valor
  from public.conta_acceso_regla r where r.patron <> '^nom_[a-z0-9_]+$' -- quieta: solo se escribe por migración
union all
select 'conta_acceso_regla · la de nóminas', count(*)::text
  from public.conta_acceso_regla r where r.patron = '^nom_[a-z0-9_]+$' -- quieta: solo se escribe por migración
union all
select 'nóminas · ' || t.nombre, case when to_regclass('public.' || t.nombre) is null then 'no está'
         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.' || t.nombre, false, true, '')))[1]::text end
  from (values ('lab_actividad'), ('nom_empresa'), ('nom_mes'), ('nom_recibo'), ('nom_linea'), ('nom_cuota')) t(nombre) -- quieta: las crea la tanda y nadie las escribe aún (sin función publicada)
order by 1;
