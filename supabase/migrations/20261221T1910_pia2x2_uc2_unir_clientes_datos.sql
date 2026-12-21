-- supabase/migrations/20261221T1910_pia2x2_uc2_unir_clientes_datos.sql
-- cambia: public.conta_despacho_empresa · prueba: supabase/staging/sql/20261221_uc2_unir_clientes_prueba.sql
-- cambia: public.conta_crm_cliente_estado · prueba: supabase/staging/sql/20261221_uc2_unir_clientes_prueba.sql
--
-- UC2 · La unión de lo que ya hay: pasa _conta_unir_clientes (la 1900) por cada despacho, con origen
-- «20261221T1910». Julio, 21/12, en la tarjeta: «Todo lo que tenga NIF». Lo medido en producción el 21/12 a las 18:43 UTC
-- (run 50872191153), en el despacho grande:
--
--   · 643 empresas del despacho casan por NIF con un solo cliente del CRM                → se enlazan;
--   · 5 casan con una ficha que aún no es cliente del CRM                                → se enlazan y se hace cliente;
--   · 687 no están en el CRM                                                              → se crea su ficha del CRM
--                                                                                           (party, papel de cliente,
--                                                                                           estado «inactivo» estimado
--                                                                                           hasta que el motor lo calcule,
--                                                                                           y una nota de sistema);
--   · 557 clientes del CRM con NIF no están en Sumied                                     → se crea su fila del despacho,
--                                                                                           sin empresa de contabilidad;
--   · las dudosas (NIF repetido en dos filas, sin NIF, ficha archivada u ocupada) NO se tocan: quedan en
--     conta_union_cliente_log con su porqué.
--
-- No borra ni cambia nada que ya estuviera unido. Escribe solo filas nuevas (party, party_role, conta_crm_cliente_estado,
-- conta_crm_cliente_nota, conta_despacho_empresa) y el party_id de las filas del despacho que estaban sin él. Todo queda en
-- conta_union_cliente_log con origen «20261221T1910»: de ahí sale la vuelta atrás. Fuera del camino del pedido.
--
-- Vuelta atrás: supabase/vuelta-atras/20261221T1910_pia2x2_uc2_unir_clientes_datos.down.sql
-- Prueba (rollback): supabase/staging/sql/20261221_uc2_unir_clientes_prueba.sql

do $$
declare r record; v jsonb;
begin
  for r in select a.id from public.accounts a where a.tax_advisor_since is not null and a.deleted_at is null order by a.id loop
    v := public._conta_unir_clientes(r.id, '20261221T1910');
    raise notice 'UC2 1910 · despacho % · %', left(r.id::text, 8), v;
  end loop;
end $$;
