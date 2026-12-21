-- scripts/conta/produccion/cuentas/req2-facturar-con-recargo.sql
--
-- REQ2 (0930) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0930 cambia en caliente conta_venta_guardar, conta_motivos_para_validar, conta_venta_modificar_emitida y conta_venta_copiar (misma firma) y no toca filas: las facturas de venta
-- y los asientos no se mueven por ella, y cada función sigue siendo una.
select clave, valor from (
  select 1 o, 'cuenta ' || f.account_id || ' · facturas de venta con recargo' clave, count(*)::text valor
    from public.customer_invoice f -- quieta: solo la cambian las personas al facturar; con recargo no había ninguna (bloqueado hasta hoy)
   where f.surcharge group by f.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || p.proname, count(*)::text from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname in ('conta_venta_guardar', 'conta_motivos_para_validar', 'conta_venta_modificar_emitida', 'conta_venta_copiar')
   group by p.proname
) t order by o, clave;
