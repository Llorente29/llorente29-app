-- supabase/migrations/20270102T1510_3lkfl1_rec3b_encender_las_carpetas.sql
--
-- REC3b · ENCENDER LA CARPETA DE LOS ACTIVOS (sí de Julio, 02/01/2027, a «Publicar y poner las 153 carpetas»). Una fila: el despacho con su Drive conectado. Desde la pasada siguiente
-- de conta-drive-guardar se busca o se crea la carpeta de cada cliente activo que no la tiene, ocho por pasada, y se empieza a leer. Si hubiera más de un despacho conectado, no se aplica:
-- el sí es para uno. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20270102T1510_3lkfl1_rec3b_encender_las_carpetas.down.sql
set local lock_timeout = '5s';
do $$
begin
  if (select count(*) from public.conta_drive_conexion where estado = 'conectada' and activa) > 1 then raise exception 'REC3b · hay más de un despacho con Drive conectado: no se enciende.'; end if;
end $$;
update public.conta_drive_conexion set carpetas_de_activos = true where estado = 'conectada' and activa and not carpetas_de_activos;
