-- supabase/vuelta-atras/20261216T0102_e7a_qbo_empresas_de_erp10.down.sql
-- E7a · vuelta atrás de la 0102: el ajuste de «Asesoría QBO», otra vez el de fábrica. Va antes que la de la 0100.
update public.accounts
   set despacho_empresas_de = 'sumied', updated_at = now()
 where id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and despacho_empresas_de = 'erp10';
