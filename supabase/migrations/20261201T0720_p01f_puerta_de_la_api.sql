-- supabase/migrations/20261201T0720_p01f_puerta_de_la_api.sql
--
-- P01f · El permiso «Facturación y cobros» (Julio, 01/12), tercer fichero: LA
-- PUERTA. La API de datos (PostgREST) llama a public.conta_antes_de_cada_peticion
-- (0700) antes de cada petición, de todos. Para quien no tiene este permiso, la
-- función sale en su segunda línea y no cambia nada; a quien lo tiene solo le
-- deja llamar a las funciones de la lista y leer las tablas de la lista
-- (conta_permiso_recurso). Lo demás: 403, «No tienes acceso a esta parte de
-- Sumied. Pídeselo a quien te invitó».
--
-- Es la forma que da Supabase (guía «Securing your API», db_pre_request): un
-- ajuste del rol authenticator y que la API vuelva a leer su configuración.
-- No pasa por aquí: Storage ni Realtime (ahí, la 0710 dice que no).
--
-- OJO, para el ensayo y para quien lo revise:
--   · El analizador de la tanda NO clasifica «alter role» (no es ninguna de sus
--     sentencias): este fichero va con «autorizo» por lo que dice esta cabecera,
--     no porque lo pida la máquina. Toca la entrada de TODAS las peticiones de
--     la API, también las del pedido.
--   · El aviso a la API (notify) sale al confirmar: en el ensayo (ROLLBACK) no
--     sale nunca. Lo que la API hace con la puerta solo se ve después del real.
--   · Si la función fallase para todos, la vuelta atrás quita el ajuste
--     (… reset pgrst.db_pre_request) y vuelve a avisar.
--
-- Vuelta atrás: supabase/vuelta-atras/20261201T0720_p01f_puerta_de_la_api.down.sql

alter role authenticator set pgrst.db_pre_request = 'public.conta_antes_de_cada_peticion';
notify pgrst, 'reload config';
