-- scripts/conta/produccion/cuentas/8fw50o-dia-por-la-conexion.sql
--
-- (2100) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No manda nada a ERP10.
select clave, valor from (
  select 1 o, 'todas las cuentas · funciones que usa la salida a ERP10 y cambian en la 2100' clave, count(*)::text valor
    from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('conta_erp10_por_salir', '_conta_traer_lo_nuevo_conocidos', '_conta_traer_lo_nuevo', '_conta_erp10_traida_sola_esta',
                     'conta_erp10_cambios_comparar', 'conta_erp10_cuadre_sociedad_asientos', 'conta_asiento_por_que_no_borrar',
                     'journal_entry_anular', 'conta_erp10_lote_apuntar', 'conta_erp10_dias_tpv_libro', 'conta_erp10_clientes_tpv')
  union all
  select 2, 'todas las cuentas · días del TPV contabilizados', count(*)::text from public.conta_tpv_dia where estado = 'contabilizado' -- quieta: solo la cambia quien contabiliza un día
  union all
  select 3, 'todas las cuentas · días del TPV enviados a ERP10', count(*)::text from public.conta_erp10_envio where dia -- quieta: ningún día ha salido todavía
) t order by o, clave;
