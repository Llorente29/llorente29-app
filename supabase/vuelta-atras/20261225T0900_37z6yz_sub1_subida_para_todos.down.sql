-- supabase/vuelta-atras/20261225T0900_37z6yz_sub1_subida_para_todos.down.sql
--
-- Vuelve a «elegidas»: no se enciende a nadie más. Las que ya se encendieron siguen encendidas (se apagan una a una en su ficha de salida a Cegid,
-- o todas con la vuelta atrás de 20261225T0200). Lo ya subido a Cegid se queda.
update public.conta_erp10_traida_libros_cuenta set subida = 'elegidas', cambiado_por = null, cambiado_por_nombre = 'vuelta atrás de SUB1', cambiado_en = now() where subida = 'todos';
