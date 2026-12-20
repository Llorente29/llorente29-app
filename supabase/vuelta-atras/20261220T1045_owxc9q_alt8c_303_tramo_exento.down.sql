-- supabase/vuelta-atras/20261220T1045_owxc9q_alt8c_303_tramo_exento.down.sql
-- ALT8c · vuelta atrás: el 303 de un autónomo vuelve a sumar la base entera de cada recibida (del respaldo).
select public._restaurar_funcion('public.conta_impuesto_303_apuntes(uuid,integer,text)', '20261220T1045_owxc9q_alt8c_303_tramo_exento');
