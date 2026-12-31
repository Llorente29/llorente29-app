-- scripts/conta/produccion/cuentas/hoy-facturas-ligera.sql
--
-- LO QUE CUENTA LA TANDA, antes y después de deshacerla. SOLO LEE. Solo mira si están las funciones y a quién llama _conta_hoy_facturas: no cuenta filas de
-- supplier_invoice (crece sola) ni llama a ninguna función con identidad. La comparación de cifras viejas y nuevas se hace aparte, antes de aplicar.
select clave, valor from (
  select 1 o, 'función ligera _conta_hoy_facturas_estado' clave, case when to_regprocedure('public._conta_hoy_facturas_estado(uuid,uuid,date,date)') is null then 'no está' else 'está' end valor
  union all
  select 2, '_conta_hoy_facturas llama a', case
      when pg_get_functiondef(to_regprocedure('public._conta_hoy_facturas(uuid,uuid[],timestamptz)')) like '%_conta_hoy_facturas_estado(%' then 'la ligera'
      when pg_get_functiondef(to_regprocedure('public._conta_hoy_facturas(uuid,uuid[],timestamptz)')) like '%conta_documentos_recibidos(%' then 'conta_documentos_recibidos' else 'otra cosa' end
) z order by o;
