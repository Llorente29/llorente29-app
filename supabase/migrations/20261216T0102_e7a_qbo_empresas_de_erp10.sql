-- supabase/migrations/20261216T0102_e7a_qbo_empresas_de_erp10.sql
--
-- E7a · El ajuste de «Asesoría QBO»: sus empresas VIENEN DE ERP10 (la lista del despacho sigue en ERP10 mientras dure; la
-- E7b la leerá de allí). DATOS: cambia una fila de accounts (la columna nueva despacho_empresas_de de la 0100), y solo si
-- sigue con lo de fábrica ('sumied'). Necesita «autorizo».
--
-- Id medido en producción, en solo lectura, el 08/12: la cuenta f4e8032d-510a-4e57-914c-4b67732d8655 («Asesoría QBO»,
-- despacho desde tax_advisor_since). Se comprueba que es un despacho; si no, no hace nada.
--
-- Vuelta atrás: supabase/vuelta-atras/20261216T0102_e7a_qbo_empresas_de_erp10.down.sql

update public.accounts a
   set despacho_empresas_de = 'erp10', updated_at = now()
 where a.id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and a.despacho_empresas_de = 'sumied'
   and a.tax_advisor_since is not null;
