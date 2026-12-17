-- supabase/vuelta-atras/20261217T1530_fd10_responsables.down.sql
--
-- FD10 · Vuelta atrás de «Quién lo lleva»: fuera lo que añade la 1530 (las funciones, el mapa de Bitrix24 → áreas y
-- los responsables por área con su historial). No toca nada que existiera antes: Bitrix24 y su copia, intactos.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
-- Los cierres primero y en orden (como la R02): borrar una tabla con clave ajena a accounts toma cierre sobre accounts, y
-- tomarlo a mitad de la vuelta atrás chocó con otras sesiones (40P01 en staging, run 50058773571).
set local lock_timeout = '20s';
lock table public.accounts in share row exclusive mode;
lock table public.conta_crm_cliente_responsable, public.conta_crm_bitrix_campo_area in access exclusive mode;
-- La cartera vuelve a ser la de FD12a (la de sus trámites), tal cual estaba.
select public._restaurar_funcion('public.conta_crm_cartera_de(uuid,uuid)', '20261217T1530_fd10_responsables');
drop function if exists public.conta_crm_cliente_responsable_proponer(uuid);
drop function if exists public._conta_crm_bitrix_valores_area(uuid);
drop function if exists public.conta_crm_bitrix_campo_area_guardar(uuid, text, text);
drop function if exists public.conta_crm_bitrix_campo_area_proponer(uuid);
drop function if exists public.conta_crm_cliente_responsable_descartar(uuid, uuid, text);
drop function if exists public.conta_crm_cliente_responsable_aceptar(uuid, uuid, text);
drop function if exists public.conta_crm_cliente_responsable_poner(uuid, uuid, text, uuid);
drop function if exists public._conta_crm_responsable_poner(uuid, uuid, text, uuid, text, text);
drop function if exists public.conta_crm_cliente_responsables(uuid, uuid);
drop function if exists public.conta_crm_responsable_de(uuid, uuid, text);
drop function if exists public._conta_crm_responsable_fichas(uuid, uuid);
drop function if exists public._conta_crm_bitrix_un_usuario(jsonb);
drop function if exists public._conta_crm_usuario_de_bitrix(uuid, text);
drop function if exists public._conta_crm_usuario_activo(uuid, uuid);
drop table if exists public.conta_crm_bitrix_campo_area;
drop table if exists public.conta_crm_cliente_responsable;
