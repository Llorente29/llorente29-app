-- scripts/conta/produccion/cuentas/claude-project-thread-clyhw4-g.sql
--
-- DRV3 · Lo que los reintentos y el freno NO pueden tocar: las carpetas que se leen y los ficheros ya vistos con fallo. SOLO LEE. Solo recuentos (T11).
-- quieta: el reloj pasa cada quince minutos y las carpetas se buscan cada veinte horas.
select 'carpetas automáticas' clave, count(*) valor from public.conta_drive_carpeta where automatica -- quieta: las busca el reloj cada veinte horas y el ensayo dura minutos
union all -- quieta: solo cambia si falla una lectura, y hoy no hay ninguna
select 'ficheros con tres fallos o más', count(*) from public.conta_drive_fichero where estado = 'error' and intentos >= 3
union all -- quieta: las conexiones las pone una persona
select 'despachos con Drive', count(*) from public.conta_drive_conexion where activa
order by clave;
