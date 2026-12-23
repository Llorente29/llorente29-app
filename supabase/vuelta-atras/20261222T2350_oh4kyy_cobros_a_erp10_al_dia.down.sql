-- supabase/vuelta-atras/20261222T2350_oh4kyy_cobros_a_erp10_al_dia.down.sql
-- ESP7 · La vuelta atrás: fuera los crons, las cinco funciones cambiadas desde su respaldo, y fuera lo nuevo. Los asientos ya hechos se quedan (son
-- cobros de verdad, y están en ERP10); los que aún no hayan salido vuelven a esperar al cuadre del mes.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'conta-erp10-cobros-al-dia') then perform cron.unschedule('conta-erp10-cobros-al-dia'); end if;
    if exists (select 1 from cron.job where jobname = 'conta-erp10-cobros-al-dia-vigilar') then perform cron.unschedule('conta-erp10-cobros-al-dia-vigilar'); end if;
  end if;
end $$;
select public._restaurar_funcion('public._conta_erp10_factura_frenada(uuid,uuid)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');
select public._restaurar_funcion('public._conta_x36_cuenta_cliente(uuid,uuid)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');
select public._restaurar_funcion('public.conta_x36_cobros_preparar(uuid,date,text)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');
select public._restaurar_funcion('public.conta_gc_asientos_preparar(uuid,date,text)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');
select public._restaurar_funcion('public.conta_erp10_facturas_al_emitir_poner(uuid,boolean,text)', '20261222T2350_oh4kyy_cobros_a_erp10_al_dia');
drop function if exists public.conta_erp10_cobros_al_dia_poner(uuid, boolean, text);
drop function if exists public.conta_erp10_cobros_al_dia_vigilar();
drop function if exists public.conta_erp10_cobros_al_dia_siguiente();
drop function if exists public.conta_erp10_cobros_al_dia(uuid, numeric);
drop function if exists public._conta_cobros_que_esperan(uuid, date);
drop function if exists public._conta_gc_cobros_al_dia(uuid, date, text, numeric);
drop function if exists public._conta_x36_cobros_al_dia(uuid, date, text, numeric);
drop function if exists public._conta_gc_asiento_soltar(uuid, jsonb, text);
drop function if exists public._conta_x36_cobro_soltar(uuid, jsonb, text);
drop function if exists public._conta_cobro_si_quitado(uuid, uuid, uuid, uuid);
drop function if exists public._conta_cobro_no_encaja(uuid, uuid);
drop function if exists public._conta_cobro_lineas_iguales(uuid, uuid, jsonb);
drop function if exists public._conta_gc_asiento_preparar_uno(uuid, jsonb, text);
drop function if exists public._conta_x36_cobro_preparar_uno(uuid, jsonb, text);
drop function if exists public._conta_cobro_quitado(uuid, uuid, uuid);
drop function if exists public._conta_factura_su_430(uuid);
drop function if exists public._conta_x36_clave_base(uuid, text);
alter table public.conta_gc_asiento drop column if exists al_dia;
alter table public.conta_erp10_cobro_asiento drop column if exists al_dia;
alter table public.conta_erp10_salida_empresa
  drop column if exists cobros_al_dia, drop column if exists cobros_al_dia_desde, drop column if exists cobros_al_dia_por,
  drop column if exists cobros_al_dia_visto_en, drop column if exists cobros_al_dia_resultado;
