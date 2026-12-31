-- supabase/vuelta-atras/20261231T1600_ub1x7q_orden_unica_cobro.down.sql
-- Vuelta atrás de UB1: repone _conta_cuota_aprobar byte a byte (de su respaldo) y quita lo que UB1 añadió. Con un cobro en marcha se niega: primero se para.
do $$ begin
  if to_regclass('public.conta_cobro_orden') is not null and exists (select 1 from public.conta_cobro_orden where estado = 'en_marcha') then
    raise exception 'UB1 vuelta atrás: hay un cobro en marcha. Páralo antes.';
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'conta-cobro-orden-seguir';
  end if;
end $$;
select public._restaurar_funcion('public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)', '20261231T1600_ub1x7q_orden_unica_cobro');
drop function if exists public.conta_cobro_orden_despertar();
drop function if exists public.conta_cobro_orden_mando(uuid, text);
drop function if exists public.conta_cobro_orden_acabar(uuid);
drop function if exists public.conta_cobro_orden_apuntar(uuid, uuid, text, text, text);
drop function if exists public.conta_cobro_orden_permiso(uuid, uuid, text, uuid, text, bigint, text);
drop function if exists public.conta_cobro_orden_notas(uuid, uuid[]);
drop function if exists public.conta_cobro_orden_estado(uuid);
drop function if exists public._conta_cobro_orden_avisar(uuid, text);
drop function if exists public.conta_cobro_orden_soltar(uuid, uuid, boolean, text);
drop function if exists public.conta_cobro_orden_turno(uuid, uuid);
drop function if exists public.conta_cobro_orden_decir(uuid, text, uuid, text, integer, bigint, integer, bigint, jsonb, jsonb, text[], jsonb, jsonb);
drop function if exists public.conta_cobro_duda_contestar(uuid, text, uuid, text, bigint);
drop function if exists public.conta_cobro_orden_datos(uuid, text);
drop table if exists public.conta_cobro_orden_cliente;
drop table if exists public.conta_cobro_orden;
drop table if exists public.conta_cobro_duda_vista;
drop table if exists public.conta_cobro_un_boton;
