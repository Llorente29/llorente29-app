-- supabase/vuelta-atras/20261226T1000_37z6yz_ret3_retencion_sobre_parte.down.sql
--
-- La función vuelve a como estaba. La base de la retención ya corregida se queda (era un error y puede haber subido ya a Cegid con ella).
select public._restaurar_funcion('public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text)', '20261226T1000_37z6yz_ret3_retencion_sobre_parte');
drop function if exists public._conta_emitida_base_retencion(uuid);
