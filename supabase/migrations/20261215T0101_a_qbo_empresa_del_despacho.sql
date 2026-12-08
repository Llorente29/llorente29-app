-- supabase/migrations/20261215T0101_a_qbo_empresa_del_despacho.sql
--
-- E6 · La empresa del despacho de «Asesoría QBO» es QBO INTEGRITY S.L. (código 1000 de ERP10). Lo dice Julio, 08/12
-- 01:00 («La empresa del despacho de "Asesoría QBO" es QBO INTEGRITY S.L. (código 1000)»). DATOS: cambia una fila de
-- accounts (la columna nueva despacho_empresa_id de la 0100), y solo si sigue vacía: si su administrador ya eligió otra
-- en la pantalla, no se toca. Necesita «autorizo».
--
-- Ids medidos en producción, en solo lectura, el 08/12 a las 00:01 UTC: la cuenta f4e8032d-510a-4e57-914c-4b67732d8655
-- («Asesoría QBO») y su empresa 58e574ec-012a-4483-9f5b-3501cc023ba4 (QBO INTEGRITY S.L., código ERP10 1000). Se
-- comprueba que la empresa es de esa cuenta y se llama así; si no, no hace nada.
--
-- Vuelta atrás: supabase/vuelta-atras/20261215T0101_a_qbo_empresa_del_despacho.down.sql
-- Prueba: supabase/staging/sql/20261215_a_configuracion_despacho_prueba.sql (en staging no está QBO: no cambia nada).

update public.accounts a
   set despacho_empresa_id = '58e574ec-012a-4483-9f5b-3501cc023ba4', updated_at = now()
 where a.id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and a.despacho_empresa_id is null
   and exists (select 1 from public.company c
                where c.id = '58e574ec-012a-4483-9f5b-3501cc023ba4' and c.account_id = a.id and c.legal_name = 'QBO INTEGRITY S.L.');
