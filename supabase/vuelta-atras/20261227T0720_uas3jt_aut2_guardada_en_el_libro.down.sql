-- supabase/vuelta-atras/20261227T0720_uas3jt_aut2_guardada_en_el_libro.down.sql
-- Vuelta atrás del AUT2: conta_documentos_recibidos, de su respaldo. Lo guardado en los libros vuelve a salir pendiente. No cambia ninguna fila.
select public._restaurar_funcion('public.conta_documentos_recibidos(uuid,date,date)', '20261227T0720_uas3jt_aut2_guardada_en_el_libro');
