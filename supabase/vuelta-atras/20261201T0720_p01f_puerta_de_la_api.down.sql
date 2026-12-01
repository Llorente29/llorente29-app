-- supabase/vuelta-atras/20261201T0720_p01f_puerta_de_la_api.down.sql
--
-- Vuelta atrás de la 0720: la API deja de llamar a la puerta. Sin ella, quien
-- tenga «Facturación y cobros» sigue sin ver nada fuera de sus tablas (la 0710
-- le dice que no), pero tampoco puede llamar a las funciones de su zona.
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
