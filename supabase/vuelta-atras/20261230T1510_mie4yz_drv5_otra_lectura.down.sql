-- supabase/vuelta-atras/20261230T1510_mie4yz_drv5_otra_lectura.down.sql
--
-- DRV5 · Los que sigan sin leerse, otra vez sin intentos: no se vuelven a pedir. Lo que ya se haya leído se queda leído.
-- sin prueba con datos: solo cambia dos contadores de ocho ficheros nombrados por su id, que solo existen en producción.
update public.conta_drive_fichero set intentos = 24, intentos_documento = 3
 where estado = 'error' and id in (
   '604e094f-89c9-4808-b3d2-4f0d2580ff70', 'adf2da22-b8d0-45f6-9ff8-482dfbd6e499', 'b2df602b-76f3-4523-93ad-e8c744a6949b', 'db716bdf-1191-45e2-a5b2-47c7ce40a49c',
   'a3f39f91-01b9-411a-b41d-ea17de5d9080', '64b590d2-9260-4988-8147-d3c9ae14b9a2', '187b23e9-4c9f-4246-ad5f-36a452fc0469', '21968687-1386-4417-a0c0-64aae628dbfc');
