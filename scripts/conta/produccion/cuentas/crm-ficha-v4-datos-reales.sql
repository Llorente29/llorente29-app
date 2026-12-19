-- scripts/conta/produccion/cuentas/crm-ficha-v4-datos-reales.sql
--
-- Ficha v4 (V4, 2330) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2330 solo añade tres funciones de lectura. Se mide que cada una es una sola y, por cuenta (regla 9), las filas de DiezREC
-- que leen (no deben cambiar).
select clave, valor from (
  select 1 o, 'cuenta ' || f.account_id || ' · facturas de DiezREC' clave, count(*)::text valor
    from public.conta_cegid_factura f -- quieta durante el ensayo: la escribe solo la lectura de DiezREC
   group by f.account_id
  union all
  select 2, 'cuenta ' || c.account_id || ' · clientes de DiezREC', count(*)::text from public.conta_cegid_cliente c group by c.account_id
  union all
  select 3, 'todas las cuentas · funciones ' || n, count(p.oid)::text
    from unnest(array['conta_nif_normal', 'conta_cegid_facturas_por_nif', 'conta_cegid_clientes_por_nif']) n
    left join pg_proc p on p.proname = n and p.pronamespace = 'public'::regnamespace
   group by n
) t order by o, clave;
