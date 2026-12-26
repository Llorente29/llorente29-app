-- supabase/vuelta-atras/20261226T2205_unymtp_recl1_la_tarea_espera.down.sql
--
-- RECL1 · Las dos funciones de antes, del respaldo, y sin el reloj. Se niega si ya se ha pedido algo solo con cosas sueltas: la comprobación de antes no lo admite.
-- sin prueba con datos: solo devuelve lo de antes; el ensayo de la vuelta atrás la pasa y compara las cuentas.
set local lock_timeout = '20s';
do $$ begin
  if exists (select 1 from public.conta_crm_documento_peticion where cardinality(requeridos) < 1) then
    raise exception 'RECL1: ya hay peticiones solo con cosas sueltas; la vuelta atrás no las admite. Para y avisa a Julio.' using errcode = 'P0001';
  end if;
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-papeles') then perform cron.unschedule('conta-crm-papeles'); end if;
  end if;
end $$;
select public._restaurar_funcion('public.conta_crm_documentos_repasar(integer)', '20261226T2205_unymtp_recl1_la_tarea_espera');
select public._restaurar_funcion('public._conta_crm_doc_cerrar_peticiones(uuid,uuid)', '20261226T2205_unymtp_recl1_la_tarea_espera');
alter table public.conta_crm_documento_peticion drop constraint if exists conta_crm_documento_peticion_requeridos_check;
alter table public.conta_crm_documento_peticion add constraint conta_crm_documento_peticion_requeridos_check check (cardinality(requeridos) between 1 and 50);
