-- supabase/vuelta-atras/20261219T0110_bch3_repaso_previo.down.sql
--
-- BCH · Vuelta atrás del repaso: borra SOLO las filas que metió la 0110 (origen = 'repaso_previo_20261219') y que sigan
-- pendientes. Las que el reloj ya procesó se quedan: ya hay tareas creadas a partir de ellas.
-- sin prueba con datos aparte: solo borra por su marca; la prueba de staging de la tanda lo comprueba.
set local lock_timeout = '20s';
delete from public.conta_crm_mensaje_analisis where origen = 'repaso_previo_20261219' and estado = 'pendiente';
