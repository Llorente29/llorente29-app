-- supabase/vuelta-atras/20261215T0200_qbo_enlaza_clientes_con_cuenta.down.sql
--
-- Vuelta atrás de la 0200: los cuatro clientes de «Asesoría QBO» sin enlace a su cuenta en Sumied, como estaban.
-- Solo quita el enlace si sigue siendo el que puso la tanda (mismo cliente, mismo despacho, misma cuenta).
-- Sin prueba con datos: en staging el despacho no está; se prueba en el ensayo de producción, con ROLLBACK.

update public.conta_gestoria_cliente g set cuenta_propia_account_id = null
  from unnest(array['07cc7a86-a84e-4f7e-b7fc-144388ee3bda', '9b4521be-0bfa-4145-8d45-0b6d9310aac2',
                    '4ed0dea6-46bc-44f7-b0cc-a9bc384b8b9e', 'e4b4dbcf-576d-449e-bee1-a2dac2835435']::uuid[],
              array['a175c0b8-2eaf-4285-9688-53042910a86e', 'a175c0b8-2eaf-4285-9688-53042910a86e',
                    'a175c0b8-2eaf-4285-9688-53042910a86e', '51ad1792-6629-4ef7-833a-b57b09a86710']::uuid[]) x(cli, pro)
 where g.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655' and g.party_id = x.cli and g.cuenta_propia_account_id = x.pro;
