-- supabase/vuelta-atras/20261229T0430_lfbg0u_emc12_del_despacho_sin_sesion.down.sql
-- EMC12 · vuelta atrás: la pasada, como la dejó EMC10. Lo que haya apuntado se queda apuntado.
select public._restaurar_funcion('public.conta_del_despacho_apuntar_todas(integer)', '20261229T0430_lfbg0u_emc12_del_despacho_sin_sesion');
