-- scripts/conta/produccion/cuentas/claude-project-thread-xu1tmt.sql
--
-- Firma con logo del correo de facturas (0600) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 0600 solo añade (la tabla conta_envio_firma y sus dos funciones): no cambia ninguna fila de lo que existe. Se mide
-- que la tabla nace vacía (la firma nace apagada) y que el envío de facturas de cada cuenta no se mueve.
select clave, valor from (
  select 1 o, 'cuenta ' || a.account_id || ' · empresas con el envío de facturas encendido / con ajuste' clave,
         (count(*) filter (where a.encendido))::text || ' / ' || count(*)::text valor
    from public.conta_envio_facturas_ajuste a -- quieta: solo la escribe un administrador al encender o apagar el envío, y no se toca durante el ensayo
   group by a.account_id
  union all
  select 2, 'todas las cuentas · tablas de la firma que existen', count(*)::text
    from pg_class where relnamespace = 'public'::regnamespace and relname = 'conta_envio_firma' and relkind = 'r'
) t order by o, clave;
