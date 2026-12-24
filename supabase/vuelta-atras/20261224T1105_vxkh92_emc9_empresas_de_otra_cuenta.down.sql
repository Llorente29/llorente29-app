-- supabase/vuelta-atras/20261224T1105_vxkh92_emc9_empresas_de_otra_cuenta.down.sql
--
-- EMC9 · El pase vuelve a mirar solo las empresas de la cuenta del despacho. Las que ya han entrado se quedan.
select public._restaurar_funcion('public.conta_emitidas_a_clientes_pendientes(integer)', '20261224T1105_vxkh92_emc9_empresas_de_otra_cuenta');
select public._restaurar_funcion('public.conta_emitida_a_cliente_apuntar(uuid,uuid,text,integer,text)', '20261224T1105_vxkh92_emc9_empresas_de_otra_cuenta');
drop function if exists public._conta_emitida_su_empresa(uuid, uuid, text);
