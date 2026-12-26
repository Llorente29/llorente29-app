-- supabase/migrations/20261227T0200_8ev2e9_lcn1_laboral_cegid.sql
--
-- LCN1 · La conexión con el laboral de Cegid (API DiezNOM), solo de lectura. SOLO AÑADE: una fila al catálogo de
-- conectores (insert … on conflict do nothing). No cambia ninguna fila que exista, ni tablas ni funciones. Nada en el
-- camino del pedido.
--
-- El conector «erp10_laboral»: UNA conexión por despacho (account_connector, scope account), con las cuatro claves en el
-- Vault (connector-credentials → connector_secret_save). Aparte de «erp10» (contabilidad) y de «erp10_empresas» (lista).
--
-- Vuelta atrás: supabase/vuelta-atras/20261227T0200_8ev2e9_lcn1_laboral_cegid.down.sql
-- Prueba (rollback): supabase/staging/sql/20261227_8ev2e9_lcn1_laboral_cegid_prueba.sql

insert into public.connector (code, name, category, connection_type, managed_by, direction, description, config_schema, features, is_available, status, sort_order)
values ('erp10_laboral', 'ERP10 del despacho · laboral', 'other', 'credentials', 'client', 'inbound',
        'Lee del laboral de Cegid (DiezNOM) los trabajadores y las nóminas. Solo lee. Una conexión por despacho.',
        jsonb_build_object('fields', jsonb_build_array(
          jsonb_build_object('key', 'client_id', 'label', 'Identificador de cliente (del correo de Cegid)', 'type', 'secret', 'required', true),
          jsonb_build_object('key', 'client_secret', 'label', 'Clave de cliente (del correo de Cegid)', 'type', 'secret', 'required', true),
          jsonb_build_object('key', 'username', 'label', 'Usuario de ERP10 del despacho', 'type', 'secret', 'required', true),
          jsonb_build_object('key', 'password', 'label', 'Contraseña de ese usuario', 'type', 'secret', 'required', true))),
        '[]'::jsonb, true, 'active', 93)
on conflict (code) do nothing;
