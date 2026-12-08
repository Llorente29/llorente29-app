-- supabase/vuelta-atras/20261216T1131_mfc_subcuentas_de_la_70000011.down.sql
--
-- MFC · Vuelta atrás de la 1131: fuera las dos subcuentas adicionales que puso (la 70000012 y la 70800012 de la empresa
-- medida). Los apuntes no se tocaron: vuelven a salir «sin marca» en el informe y la analítica.
delete from public.conta_marca_subcuenta
 where company_id = '658728c0-fcd7-46ef-a860-d4e5e6eb21d9'
   and company_account_id in ('c3647eab-d414-4aaa-98eb-8fa9962a3b27', '22dcfe9e-eb5b-4af3-bf96-4795c64869e6');
