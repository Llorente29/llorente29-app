-- scripts/conta/produccion/cuentas/gdp1-proveedores-drive.sql
--
-- GDP1 · Facturas de proveedores de contacto@ a la carpeta de gastos (20261229T2200) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2200 solo añade dos tablas y siete funciones: ninguna fila cambia y nada se enciende (sin remitentes apuntados no copia nada).
-- Por cuenta (regla 9; también las que tienen cero).
-- quieta: las carpetas de gastos activas, que la tanda no toca.
select 'cuenta ' || c.id || ' · carpetas de gastos activas' as clave, count(k.id)::text as valor
  from public.accounts c left join public.conta_drive_carpeta k on k.account_id = c.id and k.activa
 group by c.id
union all
-- quieta: los ficheros ya vistos en esas carpetas.
select 'cuenta ' || c.id || ' · ficheros vistos en Drive', count(f.id)::text
  from public.accounts c left join public.conta_drive_fichero f on f.account_id = c.id
 group by c.id
