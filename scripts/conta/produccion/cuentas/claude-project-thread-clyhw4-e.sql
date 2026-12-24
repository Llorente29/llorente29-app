-- scripts/conta/produccion/cuentas/claude-project-thread-clyhw4-e.sql
--
-- DRV2 · Lo que el rastreo de carpetas NO puede tocar: las carpetas que se leen y cómo está cada cliente. SOLO LEE. Solo recuentos (T11).
-- quieta: el reloj pasa cada quince minutos y las busca cada veinte horas.
select 'carpetas automáticas' clave, count(*) valor from public.conta_drive_carpeta where automatica -- quieta: las busca el reloj cada veinte horas y el ensayo dura minutos
union all -- quieta: las busca el reloj cada veinte horas y el ensayo dura minutos
select 'clientes con carpeta', count(*) from public.conta_cliente_a_punto where drive = 'encontrada'
union all -- quieta: las busca el reloj cada veinte horas y el ensayo dura minutos
select 'clientes sin carpeta', count(*) from public.conta_cliente_a_punto where drive = 'sin_carpeta'
order by clave;
