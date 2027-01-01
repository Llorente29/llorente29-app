-- scripts/conta/produccion/cuentas/claude-project-thread-b8ucmc.sql
--
-- CNX1 y DSP1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda no escribe en ninguna fila: todo tiene que salir igual. Con corte fijo, el 01/01/2027 a las 20:00 UTC.
select clave, valor from (
  select 1 o, 'conexiones de banco' clave, count(*)::text valor from public.bank_aggregator_connection where created_at < timestamptz '2027-01-01 20:00:00+00'
  union all select 2, 'conexiones de banco encendidas', count(*)::text from public.bank_aggregator_connection where enabled and created_at < timestamptz '2027-01-01 20:00:00+00'
  union all select 3, 'huella de las conexiones', md5(coalesce(string_agg(id::text || company_id::text || bank_name || coalesce(secret_name, '') || enabled::text, ',' order by id), '')) from public.bank_aggregator_connection where created_at < timestamptz '2027-01-01 20:00:00+00'
  union all select 4, 'carpetas de Drive', count(*)::text from public.conta_drive_carpeta where cambiada_at < timestamptz '2027-01-01 20:00:00+00'
  union all select 5, 'huella de las carpetas', md5(coalesce(string_agg(id::text || company_id::text || folder_id || activa::text || automatica::text, ',' order by id), '')) from public.conta_drive_carpeta where cambiada_at < timestamptz '2027-01-01 20:00:00+00'
) t order by o, clave;
