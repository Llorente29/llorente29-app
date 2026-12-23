-- scripts/conta/produccion/cuentas/naajzb-eliminar-empresa-tiempo.sql
--
-- (2000) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No elimina ninguna empresa.
select clave, valor from (
  select 1 o, 'todas las cuentas · empresas eliminadas en Sumied' clave, count(*)::text valor
    from public.conta_empresa_eliminada where estado = 'eliminada' -- quieta: solo la cambia quien elimina una empresa, no durante el ensayo
  union all
  select 2, 'todas las cuentas · funciones conta_empresa_eliminar', count(*)::text from pg_proc where proname = 'conta_empresa_eliminar'
) t order by o, clave;
