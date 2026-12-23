-- supabase/vuelta-atras/20261224T0437_f2g5nn_emitidas_a_clientes_2027.down.sql
-- cambia: public.conta_emisor_a_clientes · prueba: supabase/staging/sql/20261224_f2g5nn_emitidas_a_clientes_2027_prueba.sql
--
-- EMC6 · El pase vuelve a acabar el 31/12/2026. Lo que ya haya pasado se queda.
update public.conta_emisor_a_clientes set hasta = '2026-12-31'
 where company_id in ('58e574ec-012a-4483-9f5b-3501cc023ba4', 'dc43e21d-2992-4eb3-a378-c867f86d6644') and hasta = '2027-12-31';
