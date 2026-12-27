-- scripts/conta/produccion/cuentas/nom2d-base.sql
--
-- NOM2d · LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. La tanda no escribe ninguna fila: la tabla nueva nace vacía.
select 'retenciones confirmadas' as clave, case when to_regclass('public.lab_retencion_confirmada') is null then 'no está'
         else (xpath('/row/n/text()', query_to_xml('select count(*) as n from public.lab_retencion_confirmada', false, true, '')))[1]::text end as valor -- quieta: la crea la tanda y nadie la escribe aún
union all
select 'meses de nóminas', count(*)::text from public.nom_mes -- quieta: solo se escribe con la función publicada y aún no hay pantalla
order by 1;
