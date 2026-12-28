-- scripts/conta/produccion/cuentas/nom3a-retencion.sql
--
-- NOM3a · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. lab_regla es global (es ley, no dato de una cuenta): se cuenta entera,
-- con la suma de sus valores, para que la vuelta atrás demuestre que las reglas de la ALT1a, la NOM1a y las demás siguen como estaban.
select 'lab_regla · ' || r.clave as clave, count(*) || ' · ' || sum(r.valor) as valor
  from public.lab_regla r -- quieta: solo se escribe por migración
 group by r.clave
 order by 1;
