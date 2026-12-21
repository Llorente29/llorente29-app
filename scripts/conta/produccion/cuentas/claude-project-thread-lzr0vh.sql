-- scripts/conta/produccion/cuentas/claude-project-thread-lzr0vh.sql
--
-- BTAR · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. La 2200 añade cuatro columnas nulas y cuatro funciones: se mide
-- que las conexiones con el CRM y sus otras dos claves no se mueven.
select clave, valor from (
  select 1 o, 'conexiones con un CRM' clave, count(*) valor from public.conta_crm -- quieta: una conexión o su clave solo cambia cuando una persona la conecta a mano
  union all select 2, 'con clave de leer', count(*) from public.conta_crm where url_ref is not null -- quieta: una conexión o su clave solo cambia cuando una persona la conecta a mano
  union all select 3, 'con clave de escribir', count(*) from public.conta_crm where escribir_ref is not null -- quieta: una conexión o su clave solo cambia cuando una persona la conecta a mano
) x order by o;
