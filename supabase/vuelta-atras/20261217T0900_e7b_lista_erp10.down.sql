-- supabase/vuelta-atras/20261217T0900_e7b_lista_erp10.down.sql
--
-- E7b · Vuelta atrás de la 0900. Va después de la de la 0901 (que deja de leer las columnas).
--   · Las filas que creó la lectura de ERP10 («Solo en ERP10»: origen erp10, sin empresa de Sumied, sin ficha ni
--     responsable, con lo de ERP10) se borran: sin la columna erp10 no tendrían ni nombre. Las demás se quedan, con el
--     código y el origen que les puso la lectura (eso ya lo podía escribir la E7a).
--   · Fuera la función, la tabla de lecturas y las tres columnas.
--   · La conexión del conector «erp10_empresas» (y sus claves en el Vault) se quitan con «Quitar las claves» en la pantalla
--     antes de la vuelta atrás; si queda alguna, el conector se queda (no se borra una conexión con claves a ciegas).
delete from public.conta_despacho_empresa
 where origen = 'erp10' and company_id is null and party_id is null and responsable_id is null and erp10 is not null;
drop function if exists public.conta_despacho_erp10_casar(uuid, jsonb, uuid);
drop table if exists public.conta_despacho_erp10_lectura;
alter table public.conta_despacho_empresa drop column if exists erp10_falta_desde;
alter table public.conta_despacho_empresa drop column if exists erp10_leida_en;
alter table public.conta_despacho_empresa drop column if exists erp10;
delete from public.connector k
 where k.code = 'erp10_empresas' and not exists (select 1 from public.account_connector ac where ac.connector_id = k.id);
