-- supabase/vuelta-atras/20261220T0900_owxc9q_alt8_recibidas_como_erp10.down.sql
-- ALT8 · vuelta atrás: «Traer de ERP10» vuelve a como estaba (del respaldo) y se quita la auxiliar. Las filas de TipoFactura que ya se
-- guardaron y las recibidas ya corregidas se quedan (son las de ERP10).
select public._restaurar_funcion('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', '20261220T0900_owxc9q_alt8_recibidas_como_erp10');
drop function if exists public._conta_alt8_corregir_recibida(uuid, uuid, jsonb);
