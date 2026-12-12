-- supabase/vuelta-atras/20261216T1700_e5d_facturas_predefinidas.down.sql
--
-- Vuelta atrás de la 1700 (E5d): fuera las tres funciones, las dos de dentro y la tabla conta_factura_predefinida. Lo que
-- se haya cambiado en la ventana se pierde: Sumied vuelve a lo de siempre (las recibidas a la serie 2 y sin subcuenta ni %
-- deducible de la predefinida; el front sin la tabla hace lo mismo). No toca ningún asiento ni ninguna factura.

drop function if exists public.conta_predefinida_borrar(uuid, uuid);
drop function if exists public.conta_predefinida_guardar(uuid, uuid, jsonb, text);
drop function if exists public.conta_predefinidas(uuid);
drop function if exists public._conta_predefinida_json(public.conta_factura_predefinida);
drop function if exists public._conta_predefinidas_de_siempre(uuid);
drop table if exists public.conta_factura_predefinida;
