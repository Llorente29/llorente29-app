-- scripts/conta/produccion/cuentas/crm-ficha-v4-datos-reales.sql
--
-- Ficha v4 (V4, 2330) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2330 solo añade tres funciones de lectura y no toca filas: se mide que cada una es una sola. No se cuentan las filas de
-- DiezREC (conta_cegid_factura, conta_cegid_cliente): crecen solas (el trabajo conta-cegid-clientes-noche y la lectura de
-- facturas) y la tanda no las cambia.
select clave, valor from (
  select 'todas las cuentas · funciones ' || n clave, count(p.oid)::text valor
    from unnest(array['conta_nif_normal', 'conta_cegid_facturas_por_nif', 'conta_cegid_clientes_por_nif']) n
    left join pg_proc p on p.proname = n and p.pronamespace = 'public'::regnamespace
   group by n
) t order by clave;
