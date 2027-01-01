-- scripts/conta/produccion/cuentas/claude-project-thread-fm7x5b.sql
--
-- DRV8 · Lo que el cambio NO puede tocar: las carpetas, las conexiones y los ficheros ya apartados. SOLO LEE. Solo recuentos (T11).
-- quieta: las carpetas y las conexiones las pone una persona o el rastreo de cada veinte horas.
select 'carpetas activas' clave, count(*) valor from public.conta_drive_carpeta where activa -- quieta: el rastreo es cada veinte horas y el ensayo dura minutos
union all -- quieta: las conexiones las pone una persona
select 'despachos con Drive', count(*) from public.conta_drive_conexion where activa
union all -- quieta: tres fallos del documento solo salen leyendo, y leer tres veces lleva horas
select 'ficheros apartados por su documento', count(*) from public.conta_drive_fichero where estado = 'error' and intentos_documento >= 3
order by clave;
