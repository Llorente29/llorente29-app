-- supabase/vuelta-atras/20261217T1330_3gckb2_c7b2_recobro_solo.down.sql
--
-- Vuelta atrás de la 1330 (C7b2): las cuatro funciones, byte a byte como estaban (_restaurar_funcion comprueba la huella), fuera las
-- nuevas, el reloj y la columna. Las tareas, avisos y marcas ya escritos en las tarjetas se quedan: son verdad con o sin la 1330.

do $$
begin
  if to_regclass('cron.job') is not null and exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-crm-cobro-factura-tarde') then perform cron.unschedule('conta-crm-cobro-factura-tarde'); end if;
  end if;
end $$;
select public._restaurar_funcion('public._conta_crm_cobro_sincronizar(uuid)', '20261217T1330_3gckb2_c7b2_recobro_solo');
select public._restaurar_funcion('public.conta_recobro_auto_estado(uuid)', '20261217T1330_3gckb2_c7b2_recobro_solo');
select public._restaurar_funcion('public._conta_recobro_auto_pendientes()', '20261217T1330_3gckb2_c7b2_recobro_solo');
select public._restaurar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261217T1330_3gckb2_c7b2_recobro_solo');
drop function if exists public._conta_crm_cobro_factura_vigilar();
drop function if exists public._conta_crm_cobro_marca(uuid);
drop function if exists public._conta_crm_habiles_entre(date, date);
drop function if exists public._conta_crm_habil_mas(date, int);
drop function if exists public._conta_crm_cobro_responsable(uuid, uuid);
drop function if exists public.conta_recobro_primer_aviso_solo(uuid, boolean);
alter table public.conta_recobro_ajuste drop column if exists primer_aviso_desde;
