-- supabase/migrations/20261213T0746_aut1_anny_directa_simplificada.sql
--
-- AUT1 (13/12) · La empresa de la autónoma (dc43e21d-…, la del X36c y el X39) pasa a «Directa simplificada», el «Tipo de
-- régimen» de su ERP10 (lo dijo ella y lo vio Julio en su ERP10). Con eso, Contabilidad le enseña sus libros de ingresos
-- y de gastos y deja de enseñarle plan de cuentas y asientos.
--
-- ES UN UPDATE sobre una fila que existe (company_tax_profile): el analizador pide «autorizo» con el nombre entero de
-- este fichero. Cambia UNA fila y una sola columna, la que añade la 0745 (tax_regime, hasta hoy nula = plan general).
-- NO BORRA NADA: sus 681 subcuentas y sus 64 asientos se quedan en la base tal cual; solo dejan de verse con este
-- régimen. Qué se hace con ellos lo decide Julio después (descripción del PR).
-- Si la empresa no está (staging, la base local), no cambia nada. Si ya tiene un régimen puesto, no lo pisa.
--
-- Vuelta atrás: supabase/vuelta-atras/20261213T0746_aut1_anny_directa_simplificada.down.sql (la deja como estaba: nula).

update public.company_tax_profile
   set tax_regime = 'directa_simplificada'
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
   and account_id = 'f4e8032d-510a-4e57-914c-4b67732d8655'
   and tax_regime is null;
