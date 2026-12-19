-- supabase/vuelta-atras/20261219T1900_ec3ly3_ret2c_190_180_desde_libros.down.sql
-- RET2c · La vuelta atrás: el 190 y el 180 vuelven a los de antes (del respaldo).
select public._restaurar_funcion('public.conta_impuesto_190_calcular(uuid,integer)', '20261219T1900_ec3ly3_ret2c_190_180_desde_libros');
select public._restaurar_funcion('public.conta_impuesto_180_calcular(uuid,integer)', '20261219T1900_ec3ly3_ret2c_190_180_desde_libros');
