-- Vuelta atrás de supabase/migrations/20261211T0220_a_permisos_puerta.sql: la API deja de llamar a la puerta.
alter role authenticator reset pgrst.db_pre_request;
notify pgrst, 'reload config';
