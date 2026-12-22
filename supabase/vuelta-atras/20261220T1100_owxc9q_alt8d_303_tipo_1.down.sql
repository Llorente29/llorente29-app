-- supabase/vuelta-atras/20261220T1100_owxc9q_alt8d_303_tipo_1.down.sql
-- ALT8d · vuelta atrás: el 303 de un autónomo vuelve a decidir la autoliquidada solo por los totales (del respaldo, con el ALT8c).
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261220T1100_owxc9q_alt8d_303_tipo_1');
