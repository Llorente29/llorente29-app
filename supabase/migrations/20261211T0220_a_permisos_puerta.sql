-- supabase/migrations/20261211T0220_a_permisos_puerta.sql
--
-- Permisos como en ERP10, tercer fichero: LA PUERTA. La API de datos (PostgREST) llama a
-- public.conta_antes_de_cada_peticion (0200) antes de cada petición, de todos. Para quien no tiene límites (todos hoy),
-- la función sale en su segunda línea y no cambia nada. A quien los tiene solo le deja llamar a las funciones
-- clasificadas de sus módulos con su nivel, y escribir o borrar en las tablas de sus módulos con su nivel. Lo demás:
-- 403, «No tienes permiso para esto. Pídeselo al administrador de tu despacho.». Generaliza la 0720 del P01f (#909).
--
-- Es la forma que da Supabase (guía «Securing your API», db_pre_request): un ajuste del rol authenticator y que la API
-- vuelva a leer su configuración. No pasan por aquí Storage ni Realtime (Realtime sí respeta la RLS de la 0210).
--
-- OJO, para el ensayo y para quien lo revise:
--   · El analizador de la tanda marca AUTORIZO todo «alter role» (#995): este fichero va con «autorizo», y en su PROPIA
--     tanda, después de la 0200 y la 0210 y de las políticas (aplicar.txt de la tanda). Toca la entrada de TODAS las
--     peticiones de la API, también las del pedido.
--   · El aviso a la API (notify) sale al confirmar: en el ensayo (ROLLBACK) no sale nunca.
--   · Si la función fallase para todos, la vuelta atrás quita el ajuste y vuelve a avisar. Es un punto único de fallo de
--     la API entera: por eso, antes del real, el ensayo de staging DE VERDAD (.github/workflows/ensayo-permisos-staging.yml)
--     la pone con COMMIT y hace peticiones HTTP reales (anon, clave de servicio, una persona de Folvy y una con límites), y
--     la vuelta atrás de la 0200 se niega mientras la puerta siga puesta.
--
-- Vuelta atrás: supabase/vuelta-atras/20261211T0220_a_permisos_puerta.down.sql

-- Antes de engancharla: la función existe y, sin persona (como anon o la clave de servicio), sale sin error. Si no, este
-- fichero para aquí y la API sigue como estaba.
do $$ begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.path', '/rpc/una_prueba', true);
  perform set_config('request.method', 'POST', true);
  perform public.conta_antes_de_cada_peticion();
end $$;
alter role authenticator set pgrst.db_pre_request = 'public.conta_antes_de_cada_peticion';
notify pgrst, 'reload config';
