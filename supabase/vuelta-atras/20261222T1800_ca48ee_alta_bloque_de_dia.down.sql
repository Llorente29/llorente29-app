-- supabase/vuelta-atras/20261222T1800_ca48ee_alta_bloque_de_dia.down.sql
-- El alta en bloque, otra vez solo de 20:00 a 02:45 (y la vuelta del día, la de la prueba: caducada, no hace nada).
select public._restaurar_funcion('public.conta_alta_bloque_prueba_dia_vuelta()', '20261222T1800_ca48ee_alta_bloque_de_dia');
select public._restaurar_funcion('public._conta_alta_bloque_en_ventana(timestamptz)', '20261222T1800_ca48ee_alta_bloque_de_dia');
select public._restaurar_funcion('public.conta_alta_bloque_crear(uuid,jsonb,text)', '20261222T1800_ca48ee_alta_bloque_de_dia');
-- La parada de la prueba, como estaba: su hora es la de la última medida de antes de las 15:50. Una parada posterior no se toca.
update public.conta_alta_bloque_prueba_dia d set parada_en = m.en, parada_motivo = 'demasiadas conexiones'
  from (select max(en) en from public.conta_alta_bloque_prueba_medida where en < timestamptz '2026-12-22 15:50:00+01') m
 where d.id = 1 and d.parada_en is null and m.en is not null;
