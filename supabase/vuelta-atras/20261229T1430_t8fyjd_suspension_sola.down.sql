-- supabase/vuelta-atras/20261229T1430_t8fyjd_suspension_sola.down.sql
-- Vuelta atrás de SUS5: las ocho funciones como estaban y fuera lo añadido.
-- La columna `repartir` SE QUEDA (nula no hace nada): las funciones de correo de SUS5 la leen y, sin ella, no saldría ningún aviso, ni a mano.
-- Si algún recibo se saltó un aviso (1 y 3), su siguiente aviso a mano fallará por número repetido: ese recibo lo termina una persona.
select public._restaurar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261229T1430_t8fyjd_suspension_sola');
select public._restaurar_funcion('public._conta_recobro_semaforo(uuid)', '20261229T1430_t8fyjd_suspension_sola');
select public._restaurar_funcion('public.conta_recobro_auto_estado(uuid)', '20261229T1430_t8fyjd_suspension_sola');
select public._restaurar_funcion('public.conta_recobro_modelo(uuid)', '20261229T1430_t8fyjd_suspension_sola');
select public._restaurar_funcion('public._conta_recobro_auto_empezar(uuid)', '20261229T1430_t8fyjd_suspension_sola');
select public._restaurar_funcion('public._conta_recobro_auto_pendientes()', '20261229T1430_t8fyjd_suspension_sola');
select public._restaurar_funcion('public.conta_recobro_avisos_solos(uuid,boolean,text)', '20261229T1430_t8fyjd_suspension_sola');
select public._restaurar_funcion('public.conta_recobro_envio_empezar(uuid,text,boolean,boolean,integer,text,text)', '20261229T1430_t8fyjd_suspension_sola');
drop function if exists public._conta_recobro_auto_partes();
drop function if exists public.conta_recobro_auto_prevision(uuid, date);
drop function if exists public.conta_recobro_solo(uuid, boolean, boolean, text);
drop function if exists public._conta_recobro_auto_suspension_empezar(uuid);
drop function if exists public._conta_recobro_auto_suspensiones(date);
drop function if exists public._conta_recobro_auto_suspension_motivo(uuid, date, boolean);
drop function if exists public._conta_recobro_suspension_el(uuid);
drop function if exists public._conta_recobro_auto_motivo_de(uuid, date, boolean);
drop function if exists public._conta_recobro_auto_freno(uuid, boolean, boolean);
drop function if exists public._conta_recobro_lectura_freno(uuid, boolean);
drop function if exists public._conta_recobro_parada_cuenta(uuid);
drop function if exists public.conta_recobro_repartir(uuid, boolean, text);
drop function if exists public._conta_recobro_aviso_n(uuid, date);
drop function if exists public._conta_recobro_hechos(uuid);
drop function if exists public._conta_recobro_reparto(date, int, int, int);
drop function if exists public._conta_recobro_aviso_que_toca(date, int, int, int);
drop function if exists public._conta_recobro_dia_suspension(date, int);
update public.conta_recobro_ajuste set repartir = null where repartir is not null;
alter table public.conta_recobro_ajuste drop column if exists suspension_sola_por;
alter table public.conta_recobro_ajuste drop column if exists suspension_sola_at;
alter table public.conta_recobro_ajuste drop column if exists suspension_sola_desde;
