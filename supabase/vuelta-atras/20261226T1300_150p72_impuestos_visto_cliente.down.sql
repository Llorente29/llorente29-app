-- supabase/vuelta-atras/20261226T1300_150p72_impuestos_visto_cliente.down.sql
--
-- Quita las funciones del visto bueno del cliente. La pantalla deja de ofrecerlo (los correos ya mandados siguen en Nexo). La
-- tabla se queda, sin que nadie la use: lo contestado no se tira. Si hay que quitarla, en otro paso y mirándola antes.
drop function if exists public.conta_impuesto_visto_apuntar(uuid, uuid, int, text, text);
drop function if exists public.conta_impuesto_visto_leer(uuid, int, text);
drop function if exists public.conta_impuesto_visto_pedir(uuid, uuid, int, text, uuid, text, text, jsonb);
drop function if exists public._conta_impuesto_visto_ok(uuid, uuid);
