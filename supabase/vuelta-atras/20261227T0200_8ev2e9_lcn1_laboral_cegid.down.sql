-- supabase/vuelta-atras/20261227T0200_8ev2e9_lcn1_laboral_cegid.down.sql
--
-- LCN1 · Vuelta atrás: quita el conector «erp10_laboral» del catálogo. Si ya hay una conexión con claves, se queda (se
-- quita antes en la pantalla; no se borra una conexión con claves a ciegas).
delete from public.connector k
 where k.code = 'erp10_laboral' and not exists (select 1 from public.account_connector ac where ac.connector_id = k.id);
