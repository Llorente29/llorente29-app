-- supabase/vuelta-atras/20261130T2200_r24c_recobro.down.sql
-- Vuelta atrás de la 20261130T2200 (R24 · paso 3): quita las funciones y las tablas nuevas del recobro (con lo que
-- guardaron) y la columna «referencia» de conta_banco_cobro_tarjeta. No toca nada más.
drop function if exists public.conta_recobro_casar(uuid);
drop function if exists public.conta_recobro_banco_dice(text, text, numeric);
drop function if exists public.conta_recobro_redsys_aviso_datos(text);
drop function if exists public.conta_recobro_enlace_pedido(text, integer);
drop function if exists public.conta_recobro_enlace_datos(text);
drop function if exists public.conta_recobro_enlace_ver(text);
drop function if exists public.conta_recobro_aviso_resultado(uuid, boolean, text, text, text, text);
drop function if exists public.conta_recobro_aviso_empezar(uuid, boolean, text);
drop function if exists public.conta_recobro_incobrable(uuid, text);
drop function if exists public.conta_recobro_parar(uuid, text, text);
drop function if exists public.conta_recobro_reclamar_solo(uuid, boolean, text);
drop function if exists public.conta_recobro_ajustes_guardar(uuid, integer, integer, text, text, text);
drop function if exists public.conta_recobro_leer(uuid);
drop function if exists public._conta_recobro_gmail_desde(uuid);
drop function if exists public._conta_recobro_falta_gmail(uuid);
drop function if exists public._conta_recobro_otra_via_cent(jsonb);
drop function if exists public._conta_recobro_hoy();
drop function if exists public._conta_recobro_falta_tpv(uuid);
drop function if exists public._conta_recobro_empresa(uuid);
drop function if exists public._conta_recobro_marca_mala(text);
drop function if exists public._conta_recobro_correo(text);
drop table if exists public.conta_recobro_parada;
drop table if exists public.conta_recobro_aviso;
drop table if exists public.conta_recobro_enlace_intento;
drop table if exists public.conta_recobro_enlace;
drop table if exists public.conta_recobro_ajuste;
alter table public.conta_banco_cobro_tarjeta drop column if exists referencia;
