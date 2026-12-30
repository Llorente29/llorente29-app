-- supabase/migrations/20261230T1510_mie4yz_drv5_otra_lectura.sql
--
-- DRV5 · OTRA OPORTUNIDAD A OCHO PAPELES QUE NO SE LEYERON POR UN FALLO YA ARREGLADO (#1991, 30/12). Cuatro agotaron sus intentos porque la función se quedaba sin memoria
-- con los ficheros grandes; otros cuatro decían ser un PDF o un PNG y por dentro eran otra cosa. Se ponen a cero sus intentos y la pasada normal los vuelve a leer.
-- Solo esos ocho, y solo si siguen sin leerse. No crea facturas ni toca libros. Los de contraseña y la foto de más de 8.000 puntos no están: no se pueden leer.
-- Vuelta atrás: supabase/vuelta-atras/20261230T1510_mie4yz_drv5_otra_lectura.down.sql
do $$
declare v_n int;
begin
  update public.conta_drive_fichero set intentos = 0, intentos_documento = 0
   where estado = 'error' and id in (
     '604e094f-89c9-4808-b3d2-4f0d2580ff70', 'adf2da22-b8d0-45f6-9ff8-482dfbd6e499', 'b2df602b-76f3-4523-93ad-e8c744a6949b', 'db716bdf-1191-45e2-a5b2-47c7ce40a49c',
     'a3f39f91-01b9-411a-b41d-ea17de5d9080', '64b590d2-9260-4988-8147-d3c9ae14b9a2', '187b23e9-4c9f-4246-ad5f-36a452fc0469', '21968687-1386-4417-a0c0-64aae628dbfc');
  get diagnostics v_n = row_count;
  raise notice 'DRV5: % papeles se vuelven a leer.', v_n;
end $$;
