-- scripts/conta/produccion/cuentas/a1-vinculos-repetidas-anny.sql
--
-- A1b · Anny al céntimo con ERP10 · LO QUE CUENTA LA TANDA (1300), antes y después. SOLO LEE. Lo que FALTA: después, 0.
-- Sin Anny (staging), 0 antes y después. Medido 21/12 antes de la tanda: 3 y 7.
select clave, valor from (
  -- quieta: vínculos de 2020, 2022 y 2025 creados el 17/12; nada los mueve salvo esta tanda
  select 1 o, 'Vínculos de recibidas de Anny atados a otra clave que la que creó la factura' clave,
         (select count(*) from public.conta_erp10_vinculo v
            join public.conta_estimacion_erp10 k on k.company_id = v.company_id and k.tipo = 'recibida' and k.documento_id = v.doc_id and k.como = 'nueva'
           where v.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and v.modo = 'estimacion' and v.clase = 'recibida'
             and (k.ejercicio, k.actividad, k.numero) is distinct from (v.ejercicio, v.actividad, v.numero))::text valor
  union all
  -- quieta: claves de 2025 traídas el 14/12; la traída solo cambia su tipo_factura
  select 2, 'Recibidas 2025 de Anny sin N.I.F. en ERP10 sin su marca en Sumied',
         (select count(*) from public.conta_estimacion_erp10_tipo t
           where t.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and t.ejercicio = 2025 and t.actividad = 2 and t.numero in (34, 51, 52, 62, 71, 75, 78)
             and coalesce((to_jsonb(t)->>'sin_nif_erp10')::boolean, false) = false)::text  -- antes de la tanda la columna no existe
) x order by o;
