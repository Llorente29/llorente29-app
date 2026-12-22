-- scripts/conta/produccion/cuentas/crm-ficha-v4-datos-reales.sql
--
-- Ficha v4 (V4: 2330, 0745 y 0750) · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE.
-- La 2330 solo añade tres funciones de lectura y no toca filas: se mide que cada una es una sola. La 0745, que están sus dos
-- índices. La 0750, si el aviso de trámite parado lee MOVED_TIME (la vuelta atrás lo deja como antes). No se cuentan las
-- filas de DiezREC (conta_cegid_factura, conta_cegid_cliente): crecen solas (el trabajo conta-cegid-clientes-noche y la
-- lectura de facturas) y la tanda no las cambia.
select clave, valor from (
  select 'todas las cuentas · funciones ' || n clave, count(p.oid)::text valor
    from unnest(array['conta_nif_normal', 'conta_cegid_facturas_por_nif', 'conta_cegid_clientes_por_nif']) n
    left join pg_proc p on p.proname = n and p.pronamespace = 'public'::regnamespace
   group by n
  union all
  select 'todas las cuentas · índice ' || n, count(i.indexname)::text
    from unnest(array['conta_cegid_factura_nif_normal_idx', 'conta_cegid_cliente_nif_normal_idx']) n
    left join pg_indexes i on i.schemaname = 'public' and i.indexname = n
   group by n
  union all
  select 'todas las cuentas · FD9 trámite parado lee MOVED_TIME',
         coalesce((select (position('MOVED_TIME' in p.prosrc) > 0)::text from pg_proc p
                    where p.oid = to_regprocedure('public._conta_crm_ficha_avisos_calc(uuid,uuid,date)')), 'sin función')
) t order by clave;
