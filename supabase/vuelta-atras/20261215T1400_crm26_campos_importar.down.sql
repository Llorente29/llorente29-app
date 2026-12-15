-- supabase/vuelta-atras/20261215T1400_crm26_campos_importar.down.sql
--
-- CRM26 · Vuelta atrás de 20261215T1400_crm26_campos_importar: fuera sus funciones y sus tres tablas (con los valores
-- de los campos y el rastro de las importaciones). El tipo de ficha «cliente» y sus campos (conta_crm_objeto y
-- conta_crm_atributo) se quedan: son filas del motor de siempre y no estorban. Los clientes importados (party) se quedan.
-- sin prueba con datos: solo quita lo que añade la 1400 (funciones y tablas nuevas); el ensayo de la vuelta atrás la pasa en su transacción y compara las cuentas.
drop function if exists public.conta_crm_clientes_importar(uuid, jsonb, text, boolean);
drop function if exists public.conta_crm_cliente_dato_guardar(uuid, uuid, text, jsonb);
drop function if exists public.conta_crm_cliente_datos(uuid, uuid);
drop function if exists public.conta_crm_cliente_campo_ordenar(uuid, uuid[]);
drop function if exists public.conta_crm_cliente_campo_ocultar(uuid, uuid, boolean);
drop function if exists public.conta_crm_cliente_campo_guardar(uuid, uuid, text, text, text[], boolean);
drop function if exists public.conta_crm_cliente_sector(uuid, text);
drop function if exists public.conta_crm_cliente_campos(uuid);
drop function if exists public._conta_crm_campo_valor(text, jsonb, text, jsonb);
drop function if exists public._conta_crm_clave_de(uuid, text);
drop function if exists public._conta_crm_cliente_objeto(uuid);
drop function if exists public._conta_crm_ve_sensibles(uuid);
drop function if exists public._conta_crm_campos_admin(uuid);
drop table if exists public.conta_crm_importacion;
drop table if exists public.conta_crm_cliente_dato;
drop table if exists public.conta_crm_plantilla_cliente;
