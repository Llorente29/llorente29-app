-- supabase/vuelta-atras/20261222T1800_ca48ee_alta_bloque_de_dia.down.sql
-- El alta en bloque, otra vez solo de 20:00 a 02:45 (y la vuelta del día, la de la prueba: caducada, no hace nada).
select public._restaurar_funcion('public.conta_alta_bloque_prueba_dia_vuelta()', '20261222T1800_ca48ee_alta_bloque_de_dia');
select public._restaurar_funcion('public._conta_alta_bloque_en_ventana(timestamptz)', '20261222T1800_ca48ee_alta_bloque_de_dia');
select public._restaurar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261222T1800_ca48ee_alta_bloque_de_dia');
