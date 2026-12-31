-- COR1 · vuelta atrás: fuera la recogida del correo. Lo recogido se queda en el buzón (el origen «correo» se sigue admitiendo).
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-cyn-correo') then perform cron.unschedule('conta-cyn-correo'); end if;
  end if;
end $$;
drop trigger if exists conta_cyn_a_callada on public.conta_cyn_notificacion;
drop function if exists public._conta_cyn_correo_callada();
drop function if exists public.conta_cyn_correo_despertar();
drop function if exists public.conta_cyn_correo_encender(uuid, boolean);
drop function if exists public.conta_cyn_correo_estado(uuid);
drop function if exists public.conta_cyn_correo_apuntar(uuid, uuid, text, jsonb, jsonb);
drop function if exists public.conta_cyn_correo_mirado(uuid, text, text, text, timestamptz);
drop function if exists public.conta_cyn_correo_pasada(uuid, text);
drop function if exists public.conta_cyn_correo_mirados(uuid, text[]);
drop function if exists public.conta_cyn_correo_toca();
drop table if exists public.conta_cyn_correo_mirado;
drop table if exists public.conta_cyn_correo;

-- Como estaban, del respaldo que guardó la migración.
select public._restaurar_funcion('public._conta_crm_avisar(uuid, uuid, text, text, uuid, uuid)', '20261230T2110_4ujgub_cor1_correo');
select public._restaurar_funcion('public._conta_cyn_estado_ver(text, timestamptz, text)', '20261230T2110_4ujgub_cor1_correo');
select public._restaurar_funcion('public.conta_cyn_buzon(uuid, boolean)', '20261230T2110_4ujgub_cor1_correo');
select public._restaurar_funcion('public.conta_cyn_poner_plazo(uuid, date, text, date)', '20261230T2110_4ujgub_cor1_correo');
select public._restaurar_funcion('public._conta_cyn_avisar_a(uuid, uuid, uuid, text, text)', '20261230T2110_4ujgub_cor1_correo');

alter table public.conta_cyn_notificacion drop column if exists propuesta;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
