-- scripts/conta/produccion/cuentas/claude-project-thread-nckrhm.sql
--
-- GDR1c · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. No mueve filas: se mide, por cuenta (regla 9), lo guardado en
-- Drive y los correos apuntados, que tienen que salir igual antes y después.
select clave, valor from (
  select 1 o, 'cuenta ' || account_id || ' · ficheros guardados en Drive' clave, count(*)::text valor
    from public.conta_drive_guardado where estado = 'guardado' group by account_id
  union all
  select 2, 'cuenta ' || account_id || ' · correos apuntados', count(*)::text from public.conta_drive_mensaje group by account_id
  union all
  select 3, 'todas las cuentas · filas de conta_drive_guardado', count(*)::text from public.conta_drive_guardado
) x order by o, clave;
