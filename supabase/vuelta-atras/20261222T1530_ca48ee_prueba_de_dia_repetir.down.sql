-- supabase/vuelta-atras/20261222T1530_ca48ee_prueba_de_dia_repetir.down.sql
-- La prueba, parada, y la función como estaba (del respaldo).
update public.conta_alta_bloque_prueba_dia set parada_en = now(), parada_motivo = 'vuelta atrás' where id = 1 and parada_en is null;
select public._restaurar_funcion('public.conta_alta_bloque_prueba_dia_vuelta()', '20261222T1530_ca48ee_prueba_de_dia_repetir');
