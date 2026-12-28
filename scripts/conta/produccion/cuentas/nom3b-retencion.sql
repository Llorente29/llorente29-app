-- scripts/conta/produccion/cuentas/nom3b-retencion.sql
--
-- NOM3b · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. La tanda no escribe ninguna fila.
select 'retenciones puestas a mano' as clave, count(*)::text as valor from public.lab_retencion_confirmada -- quieta: hoy no hay ninguna y nadie calcula nóminas todavía
union all
select 'meses de nóminas', count(*)::text from public.nom_mes -- quieta: ninguno; con meses, los calcula una persona del despacho
union all
select 'modelos 145', count(*)::text from public.lab_modelo_145 -- quieta: ninguno; se firman de uno en uno en la ficha
order by 1;
