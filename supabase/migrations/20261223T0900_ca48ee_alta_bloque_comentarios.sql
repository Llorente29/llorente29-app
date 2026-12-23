-- supabase/migrations/20261223T0900_ca48ee_alta_bloque_comentarios.sql
--
-- Solo un comentario: qué es hoy el horario del alta en bloque. No cambia ninguna función ni fila.
-- Vuelta atrás: supabase/vuelta-atras/20261223T0900_ca48ee_alta_bloque_comentarios.down.sql
comment on function public._conta_alta_bloque_en_ventana(timestamptz) is
  'Horario del alta en bloque de ERP10: de 07:30 a 02:45 de Madrid. De 07:30 a 20:00, solo si ningún freno ha saltado ese día (conta_alta_bloque_prueba_dia).';
