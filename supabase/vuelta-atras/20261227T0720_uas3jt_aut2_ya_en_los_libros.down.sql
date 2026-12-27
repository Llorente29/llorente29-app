-- supabase/vuelta-atras/20261227T0720_uas3jt_aut2_ya_en_los_libros.down.sql
-- sin prueba con datos: solo quita una función de lectura que no usa nadie.
-- AUT2 · fuera la función añadida (nada más se tocó).
drop function if exists public._conta_recibida_en_libros(uuid, uuid);
