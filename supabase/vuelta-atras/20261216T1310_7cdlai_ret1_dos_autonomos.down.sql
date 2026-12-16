-- supabase/vuelta-atras/20261216T1310_7cdlai_ret1_dos_autonomos.down.sql
--
-- RET1 · Vuelta atrás de la 1310: quita la retención de profesionales de la ficha de los dos clientes que marcó.
update public.customer_fiscal f
   set withholding_rate_id = null
 where f.account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and f.party_id in ('3abb2fce-c523-4df5-85ea-b696b0ead0d6', '95839b75-b8b4-4e22-b4b3-1e066d626872')
   and f.withholding_rate_id = (select id from public.withholding_rate where is_system and code = 'profesional' and rate = 15);
