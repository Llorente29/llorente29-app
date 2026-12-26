-- Vuelta atrás del permiso para las 44 emitidas que faltan: se quitan los dos permisos. Lo que haya entrado se queda (es lo que hay en ERP10).
-- sin prueba con datos: solo quita permisos.
delete from public.conta_erp10_traida_libros_permiso where motivo = 'Emitidas que están en ERP10 y el alta no metió en Sumied.';
