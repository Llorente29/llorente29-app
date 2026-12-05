-- supabase/vuelta-atras/20261211T0100_a_usuarios_entrada.down.sql
-- Usuarios y entrada · vuelta atrás de la 0100: las cinco funciones, las tres tablas y la columna, fuera. Los usuarios
-- de Supabase de los usuarios de despacho se quedan (sin su fila no entran por usuario y clave; los quita conta-usuarios
-- si se vuelve a aplicar, o un administrador). No toca ninguna otra fila.
drop function if exists public.conta_usuarios_del_despacho(uuid);
drop function if exists public.conta_usuario_clave_cambiada();
drop function if exists public.conta_despacho_direccion_poner(uuid, text);
drop function if exists public.conta_despacho_por_direccion(text);
drop function if exists public.current_user_es_admin_de(uuid);
drop table if exists public.conta_entrada_enlace;
drop table if exists public.conta_entrada_intento;
drop table if exists public.conta_usuario;
drop index if exists public.accounts_despacho_direccion_key;
alter table public.accounts drop column if exists despacho_direccion;
