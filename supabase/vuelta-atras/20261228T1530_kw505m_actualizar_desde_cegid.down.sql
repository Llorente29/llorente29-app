-- Vuelta atrás de 20261228T1530 (LAB3f · Actualizar con Cegid): se quitan el botón, su cola y sus dos tablas, y _lab_listado_cuenta queda como estaba.
-- Los trabajadores ya traídos se quedan: se deshacen por su lote (lab_listado_deshacer), no aquí.
set local lock_timeout = '10s';
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-laboral-actualizar') then perform cron.unschedule('conta-laboral-actualizar'); end if;
  end if;
end $$;
select public._restaurar_funcion('public._lab_listado_cuenta()', '20261228T1530');
drop function if exists public.lab_cegid_actualizar(), public.lab_cegid_cada_dia(boolean), public.lab_cegid_decidir(uuid, bigint, boolean), public.lab_cegid_estado(),
  public._lab_cegid_soltar(uuid, int), public._lab_cegid_parar(uuid, text), public._lab_cegid_despertar(), public._lab_cegid_guardar(uuid, uuid, text, text, uuid, jsonb, jsonb), public._lab_cegid_listado(uuid, text, jsonb),
  public._lab_cegid_tomar(uuid), public._lab_cegid_pedir(uuid, uuid, boolean), public._lab_cegid_hora(), public._lab_cegid_situacion(public.lab_cegid_empresa), public._lab_cegid_traido(public.lab_cegid_empresa),
  public._lab_cegid_ocupado(), public._lab_cegid_latido(uuid);
drop table if exists public.lab_cegid_empresa, public.lab_cegid_vuelta;
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
