-- supabase/vuelta-atras/20261214T1912_sus1_cliente_suspendido.down.sql
--
-- SUS1 · Vuelta atrás de la 1912 (después de la de la 1913): fuera las funciones y las tablas nuevas. El chat «Cobros»,
-- si llegó a nacer, se queda (es un chat del CRM más, con sus mensajes).
drop function if exists public.conta_recobro_suspension_ajuste_guardar(uuid, jsonb);
drop function if exists public.conta_recobro_suspension_ajuste_leer(uuid);
drop function if exists public.conta_cliente_suspension_historial(uuid, uuid);
drop function if exists public.conta_clientes_suspendidos(uuid);
drop function if exists public.conta_cliente_suspension_levantar(uuid, text);
drop function if exists public._conta_cliente_puedo_levantar(uuid);
drop function if exists public._conta_cliente_reactivar_al_pagar();
drop function if exists public._conta_cliente_levantar(uuid, text, uuid, text, text);
drop function if exists public._conta_cliente_suspender_al_enviar();
drop function if exists public._conta_cliente_suspension_avisar(uuid, text);
drop function if exists public._conta_cliente_chat_cobros(uuid, uuid[]);
drop function if exists public._conta_cliente_destinatarios(uuid, uuid);
drop function if exists public._conta_cliente_registros(uuid, uuid);
drop function if exists public._conta_euros(integer);
drop function if exists public._conta_cliente_nombre(uuid);
drop function if exists public._conta_cliente_debe(uuid, uuid);
drop table if exists public.conta_recobro_suspension_ajuste;
drop table if exists public.conta_cliente_suspension_evento;
drop table if exists public.conta_cliente_suspension;
