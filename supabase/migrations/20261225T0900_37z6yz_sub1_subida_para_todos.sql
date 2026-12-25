-- supabase/migrations/20261225T0900_37z6yz_sub1_subida_para_todos.sql
-- cambia: public.conta_erp10_traida_libros_cuenta · prueba: supabase/staging/sql/20261225_37z6yz_sub1_subida_para_todos_prueba.sql
--
-- SUB1, segundo paso (Julio, 24/12/2026: «sí, hazlo y encárgate de comprobar que es correcto, y si lo es hazlo para todos y para los futuros»).
-- Comprobado el 25/12: las 16 facturas subidas a los primeros ocho clientes volvieron de Cegid iguales a lo mandado, sin repetidas en ningún lado, y el cuadre de la noche
-- de los que ya le tocó (22, 435, 663 y 840) da 0 diferencias; en el 78 solo faltan sus dos facturas paradas por la retención.
-- Pasa el interruptor de «elegidas» a «todos». Desde ahí conta_erp10_subida_repasar(), cada cuarto de hora, enciende a cada autónomo SOLO cuando cumple
-- _conta_erp10_subida_porque_no (Cegid leído entero, nada en espera, un cuadre hecho y sin diferencias del 4.º trimestre), también a los que entren después.
-- Al que una persona se la apagó no se la vuelve a encender. No sube ni casa ninguna factura: lo hacen las pasadas, una a una y con sus frenos.
-- Vuelta atrás: supabase/vuelta-atras/20261225T0900_37z6yz_sub1_subida_para_todos.down.sql.

update public.conta_erp10_traida_libros_cuenta set subida = 'todos', cambiado_por = null, cambiado_por_nombre = 'Julio, 24/12', cambiado_en = now()
 where modo = 'encendido' and subida = 'elegidas';
