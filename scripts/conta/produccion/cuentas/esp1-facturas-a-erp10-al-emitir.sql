-- scripts/conta/produccion/cuentas/esp1-facturas-a-erp10-al-emitir.sql
-- ESP1 (1700) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE, y solo columnas que existen antes de la tanda.
--   1. Huella de _conta_erp10_factura_frenada (cambia con la tanda, y vuelve con la vuelta atrás).
--   2. Regla 31: las empresas con la salida a ERP10 encendida, por cuenta (regla 9). La tanda no cambia ninguna.

select clave, valor from (
  -- quieta: solo la cambia esta tanda
  select 1 o, 'Huella de _conta_erp10_factura_frenada' clave, md5(pg_get_functiondef('public._conta_erp10_factura_frenada(uuid,uuid)'::regprocedure)) valor
  union all
  -- quieta: solo la escribe Ajustes › Salida a ERP10 (encender, código)
  select 2 o, 'cuenta ' || z.account_id || ' · empresas con la salida a ERP10 encendida' clave, count(*)::text valor
    from public.conta_erp10_salida_empresa z where z.encendida group by z.account_id
) q order by o, clave;
