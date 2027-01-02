-- scripts/conta/produccion/cuentas/claude-project-thread-b8ucmc.sql
--
-- CTL1 y CTL2 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda solo escribe control_desde en conta_drive_conexion: lo demás tiene que salir
-- igual. Con corte fijo, el 02/01/2027 a las 06:00 UTC.
select clave, valor from (
  select 1 o, 'conexiones de Drive' clave, count(*)::text valor -- quieta: solo crece cuando una persona conecta el Drive de un despacho
    from public.conta_drive_conexion
  union all select 2, 'huella de las conexiones', md5(coalesce(string_agg(account_id::text || estado || activa::text || coalesce(carpeta_madre_id, '') || guardar_desde::text, ',' order by account_id), '')) -- quieta: solo cambia cuando una persona conecta, apaga o elige carpeta
    from public.conta_drive_conexion
  union all select 3, 'ficheros guardados', count(*)::text from public.conta_drive_guardado where creado_at < timestamptz '2027-01-02 06:00:00+00'
  union all select 4, 'correos mirados', count(*)::text from public.conta_drive_mensaje where visto_at < timestamptz '2027-01-02 06:00:00+00'
  union all select 5, 'correos de proveedores', count(*)::text from public.conta_drive_proveedor_correo where visto_at < timestamptz '2027-01-02 06:00:00+00'
) t order by o, clave;
