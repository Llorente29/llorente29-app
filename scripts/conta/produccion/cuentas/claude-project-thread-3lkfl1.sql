-- scripts/conta/produccion/cuentas/claude-project-thread-3lkfl1.sql
--
-- REC1 · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La tanda solo añade funciones que leen: todo tiene que salir igual. Son las cifras de «Qué falta por llegar» que no
-- cambian solas entre las dos medidas. Con corte fijo, el 02/01/2027 a las 06:00 UTC.
select clave, valor from (
  select 1 o, 'empresas activas' clave, count(*)::text valor from public.company where is_active and created_at < timestamptz '2027-01-02 06:00:00+00'
  union all select 2, 'empresas activas sin ninguna carpeta de Drive en lectura', count(*)::text from public.company c where c.is_active and c.created_at < timestamptz '2027-01-02 06:00:00+00'
      and not exists (select 1 from public.conta_drive_carpeta k where k.company_id = c.id and k.activa)
  union all select 3, 'carpetas de Drive en lectura', count(*)::text -- quieta: solo cambia cuando una persona pone o apaga una carpeta
    from public.conta_drive_carpeta where activa
  union all select 4, 'empresas activas con la subida a Cegid encendida', count(*)::text -- quieta: solo cambia cuando una persona enciende o apaga la subida de una empresa
    from public.conta_erp10_salida_empresa z join public.company c on c.id = z.company_id and c.is_active where z.encendida and not coalesce(z.es_pruebas, false)
  union all select 5, 'ficheros de Drive que no se pudieron leer', count(*)::text from public.conta_drive_fichero where estado in ('error', 'no_se_lee') and visto_at < timestamptz '2027-01-02 06:00:00+00'
  union all select 6, 'facturas recibidas de antes del corte', count(*)::text from public.supplier_invoice where created_at < timestamptz '2027-01-02 06:00:00+00'
) t order by o, clave;
