-- scripts/conta/produccion/cuentas/claude-project-thread-nckrhm.sql
--
-- GDR1d · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda solo añade una función y un reloj: no mueve filas.
-- Se mide, con corte fijo, lo guardado en Drive por cuenta (regla 9).
select clave, valor from (
  select 1 o, 'cuenta ' || account_id || ' · ficheros guardados en Drive' clave, count(*)::text valor
    from public.conta_drive_guardado where estado = 'guardado' and creado_at < timestamptz '2026-12-18 22:00:00+01' group by account_id
) x order by o, clave;
