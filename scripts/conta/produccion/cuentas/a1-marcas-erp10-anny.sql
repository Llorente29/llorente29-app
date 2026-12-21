-- scripts/conta/produccion/cuentas/a1-marcas-erp10-anny.sql
--
-- A1 · Anny al céntimo con ERP10 · LO QUE CUENTA LA TANDA (0900), antes y después. SOLO LEE. Cada medida es lo que FALTA: después, 0.
-- Sin Anny (staging), 0 antes y después. Medido 21/12 antes de la tanda: 57 y 1.
select clave, valor from (
  -- quieta: las 57 son de diciembre y ya están en ERP10; el cuadre de la noche no resuelve ninguna hasta esta tanda
  select 1 o, 'Emitidas de Anny con TipoFactura/Clave340 0 en ERP10 sin su marca en Sumied' clave,
         (select count(*) from public.conta_erp10_vinculo v
           where v.company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and v.clase = 'emitida' and to_jsonb(v)->>'tipo_factura_erp10' is null  -- antes de la tanda la columna no existe
             and exists (select 1 from public.conta_erp10_cuadre_diferencia d where d.company_id = v.company_id and d.resuelta_en is null and d.libro = 'emitida'
                          and d.campo = 'tipo_factura' and d.valor_erp10 = '0' and d.ejercicio = v.ejercicio and d.actividad = v.actividad and d.numero = v.numero))::text valor
  union all
  -- quieta: una traída anulada de 2026
  select 2, 'Traída 597 de Anny sin su 15 % de retención',
         (select count(*) from public.conta_estimacion_emitida where id = '5dc4d54d-6912-42d7-a0a8-0e461a43e479' and retencion_pct is null)::text
) x order by o;
