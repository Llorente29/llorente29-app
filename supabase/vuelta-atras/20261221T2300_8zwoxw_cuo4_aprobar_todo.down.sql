-- supabase/vuelta-atras/20261221T2300_8zwoxw_cuo4_aprobar_todo.down.sql
-- Vuelta atrás de CUO4: quita el disparador de las facturas, deja las ocho funciones byte a byte como estaban (de su respaldo) y quita lo nuevo.
-- Las aprobaciones ya hechas siguen siendo de quien las hizo: con alguna de «todo» vigente se niega, porque CUO2 las leería como si fueran solo de cuotas.
do $$ begin
  if exists (select 1 from public.conta_cuota_aprobacion where desglose is not null and estado = 'vigente') then
    raise exception 'CUO4 vuelta atrás: hay cobros aprobados con cargos sueltos y trabajos extra. Decide antes qué se hace con esas aprobaciones.';
  end if;
end $$;
drop trigger if exists trg_conta_gc_cobro_factura_cuo4 on public.conta_gc_cobro_factura;
select public._restaurar_funcion('public._conta_cuota_aprobar(uuid,text,uuid,text,integer,bigint,jsonb,jsonb)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._restaurar_funcion('public._conta_cuota_frenan(uuid,text)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._restaurar_funcion('public.conta_cuota_aprobacion_estado(uuid,text)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._restaurar_funcion('public.conta_cuotas_vigilar_guardar(uuid,text,date,jsonb,jsonb,boolean,jsonb)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._restaurar_funcion('public.conta_extra_nota_emitir(uuid,integer)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._restaurar_funcion('public.conta_extra_nota_candado(uuid,integer,date,boolean)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._restaurar_funcion('public.conta_qbo_comprobar(uuid,text,text,jsonb,jsonb,text)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
select public._restaurar_funcion('public.conta_previsto_dejar_fuera(uuid,text,uuid,text)', '20261221T2300_8zwoxw_cuo4_aprobar_todo');
do $$ begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'conta-cobro-exige-vigilar';
end $$;
drop function if exists public.conta_cobro_exige_vigilar_despertar(date);
drop function if exists public._conta_gc_cobro_factura_cuo4();
drop function if exists public._conta_cobros_frenados(uuid, text);
drop function if exists public._conta_cobro_factura_porque(uuid, text);
drop function if exists public._conta_extra_sin_aprobar(uuid);
drop function if exists public.conta_cobro_todo_del_mes(uuid, text);
drop function if exists public._conta_cobro_extras_del_mes(uuid, text);
drop function if exists public._conta_extra_mes_cobro(uuid);
drop function if exists public._conta_cobro_cerrados(uuid, text);
drop function if exists public._conta_cobro_se_compara(uuid);
drop function if exists public._conta_cobro_pausada(uuid);
drop function if exists public._conta_cobro_fuera_del_mes(uuid, text);
drop function if exists public._conta_gc_del_mes(uuid, text);
drop function if exists public._conta_gc_tope_anterior(uuid, text);
drop function if exists public._conta_cuota_rige(uuid, text);
drop function if exists public._conta_cobro_exige(uuid, text);
alter table public.conta_cuota_aprobacion drop column if exists desglose;
drop table if exists public.conta_cobro_exige_aprobacion;
