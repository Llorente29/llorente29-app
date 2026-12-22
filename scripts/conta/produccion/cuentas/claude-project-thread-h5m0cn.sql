-- scripts/conta/produccion/cuentas/claude-project-thread-h5m0cn.sql
--
-- ALT7b · Alta en bloque en caliente (2000) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2000 cambia cuatro funciones (_conta_estimacion_empresa, conta_alta_erp10_codigo, conta_erp10_cuadre_pendientes, conta_erp10_cuadre_reservar)
-- y añade conta_alta_bloque_traer. Ninguna tabla ni fila se mueve. Se cuentan, por cuenta (regla 9) y con un corte fijo (19/12/2026 a las 20:00 de Madrid),
-- las salidas a ERP10 y cuántas están encendidas (no deben cambiar), y cuántas funciones hay con esos nombres (+1 conta_alta_bloque_traer, mismo número del resto).
select clave, valor from (
  select 1 o, 'cuenta ' || s.account_id || ' · salidas a ERP10 (total · encendidas · en prueba)' clave,
         count(*)::text || ' · ' || count(*) filter (where s.encendida)::text || ' · ' || count(*) filter (where s.en_prueba_item is not null)::text valor
    from public.conta_erp10_salida_empresa s where s.cambiado_en < timestamptz '2026-12-19 20:00:00+01' group by s.account_id
  union all
  select 2, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace
     and p.proname in ('_conta_estimacion_empresa', 'conta_alta_erp10_codigo', 'conta_erp10_cuadre_pendientes', 'conta_erp10_cuadre_reservar', 'conta_alta_bloque_traer') group by p.proname
) t order by o, clave;
