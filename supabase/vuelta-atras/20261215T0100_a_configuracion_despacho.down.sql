-- supabase/vuelta-atras/20261215T0100_a_configuracion_despacho.down.sql
-- Configuración › Datos e imagen (E6) · vuelta atrás de la 0100: las dos funciones y las diez columnas (con sus
-- restricciones), fuera; con ellas, el contacto del despacho. accounts.logo_url, name, legal_name y cif son de antes: se quedan como
-- estén (lo que haya puesto el administrador con la pantalla no se deshace). No toca ninguna otra fila.
drop function if exists public.conta_despacho_logo_poner(uuid, text);
drop function if exists public.conta_despacho_datos_poner(uuid, jsonb);
alter table public.accounts drop column if exists despacho_listado_filas_alternas;
alter table public.accounts drop column if exists despacho_listado_usuario;
alter table public.accounts drop column if exists despacho_listado_hora;
alter table public.accounts drop column if exists despacho_listado_fecha;
alter table public.accounts drop column if exists despacho_pie;
alter table public.accounts drop column if exists despacho_color_acento;
alter table public.accounts drop column if exists despacho_color_principal;
alter table public.accounts drop column if exists despacho_empresa_id;
alter table public.accounts drop column if exists contacto_telefono;
alter table public.accounts drop column if exists contacto_email;
