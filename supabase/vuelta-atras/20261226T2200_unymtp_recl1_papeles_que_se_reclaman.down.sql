-- supabase/vuelta-atras/20261226T2200_unymtp_recl1_papeles_que_se_reclaman.down.sql
--
-- RECL1 · Quita lo que añade. Se niega si ya se ha pedido algo con ello o ha salido algún recordatorio: se perdería.
-- sin prueba con datos: solo quita lo nuevo; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
do $$ begin
  if to_regclass('public.conta_crm_papeles_reclamo') is not null and (exists (select 1 from public.conta_crm_papeles_reclamo) or exists (select 1 from public.conta_crm_papel_suelto)
     or exists (select 1 from public.conta_crm_papeles_recordatorio)) then
    raise exception 'RECL1: ya hay documentos pedidos o recordatorios; la vuelta atrás los borraría. Para y avisa a Julio.' using errcode = 'P0001';
  end if;
end $$;
drop function if exists public.conta_crm_papeles_recibir(text, jsonb);
drop function if exists public.conta_crm_papeles_entrar(text);
drop function if exists public.conta_crm_papeles_pasada(timestamptz);
drop function if exists public.conta_crm_papeles_dejar(uuid);
drop function if exists public.conta_crm_papeles_recibido(uuid);
drop function if exists public.conta_crm_papeles_reclamar(uuid, boolean);
drop function if exists public.conta_crm_papeles_poner(uuid, boolean, integer, integer, integer, text, integer);
drop function if exists public.conta_crm_papeles_cuantos(uuid, integer, integer, integer);
drop function if exists public._conta_crm_papeles_les_toca(uuid, integer, integer, integer);
drop function if exists public.conta_crm_papeles_pendientes(uuid);
drop function if exists public.conta_crm_papeles_como(uuid);
drop function if exists public.conta_crm_papeles_pedir(uuid, uuid, uuid[], text[], text, text, date, boolean, text);
drop function if exists public._conta_crm_papeles_cerrar(uuid, text);
drop function if exists public._conta_crm_papeles_suya(uuid);
drop function if exists public._conta_crm_papeles_enlace(uuid);
drop function if exists public._conta_crm_papeles_texto(uuid, text[], text);
drop function if exists public._conta_crm_papeles_despacho(uuid);
drop function if exists public._conta_crm_papeles_se_reclama(uuid, uuid);
drop function if exists public._conta_crm_papeles_lista(uuid, timestamptz, integer, integer, integer);
drop function if exists public._conta_crm_papeles_faltan(uuid);
drop table if exists public.conta_crm_papeles_recordatorio;
drop table if exists public.conta_crm_papeles_reclamo;
drop table if exists public.conta_crm_papel_suelto;
drop table if exists public.conta_crm_papeles_ajuste;
