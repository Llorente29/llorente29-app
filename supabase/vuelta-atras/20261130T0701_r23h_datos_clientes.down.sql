-- supabase/vuelta-atras/20261130T0701_r23h_datos_clientes.down.sql
--
-- R23h · La vuelta atrás: quita las funciones de «Datos de los clientes», lo contestado por CartoCiudad y las columnas de
-- la dirección de Cegid. Va después de la vuelta atrás de la 0702. Lo ya escrito en las fichas se queda. La vuelta atrás
-- deja la base exactamente como estaba (lo comprueba la prueba de staging), así que también quita el apunte
-- (conta_cliente_dato_cambio): si hay que deshacer algo de lo escrito, se saca antes con su valor de antes.
-- Los avisos de choque que haya apuntado la lectura se quedan como están (se quitan con «Ya lo he revisado»).
drop function if exists public.conta_clientes_datos_para_bitrix(uuid);
drop function if exists public._conta_crm_choques_apuntar(uuid, uuid, text, text, text, jsonb, jsonb);
drop function if exists public._conta_crm_choques_cerrar(uuid);
drop function if exists public.conta_cliente_cp_buscado_guardar(uuid, uuid, text, text, text, text, text, jsonb);
drop function if exists public.conta_cliente_dato_guardar(uuid, uuid, text, text, text);
drop function if exists public.conta_clientes_datos_aplicar(uuid, int);
drop function if exists public._conta_cliente_dato_escribir(uuid, uuid, text, text, text, text, text, uuid);
drop function if exists public.conta_clientes_datos(uuid);
drop function if exists public._conta_clientes_datos(uuid);
drop function if exists public._conta_dato(text, text, jsonb, text, text, text, boolean, text[], text);
drop function if exists public._conta_cp_municipio_de(text, text);
drop function if exists public._conta_cp_municipios(text);
drop function if exists public._conta_telefono(text);
drop function if exists public._conta_correo_ok(text);
drop function if exists public._conta_nombre_comparar(text, text);
drop function if exists public._conta_es_sociedad(text);
drop function if exists public._conta_nombre_palabras(text);
drop function if exists public._conta_nif_clase(text);
drop table if exists public.conta_cliente_cp_buscado;
drop table if exists public.conta_cliente_dato_cambio;
alter table public.conta_cegid_cliente drop column if exists telefonos;
alter table public.conta_cegid_cliente drop column if exists provincia;
alter table public.conta_cegid_cliente drop column if exists poblacion;
alter table public.conta_cegid_cliente drop column if exists codigo_postal;
alter table public.conta_cegid_cliente drop column if exists direccion;
