-- Vuelta atrás de LAB9b: el cálculo del mes como estaba y fuera las funciones de decidir. Las decisiones ya tomadas
-- (fechas, claves, bajas y su línea en lab_cambio) se quedan: son datos. Las columnas clave_anterior y clave_desde, también.
set local lock_timeout = '10s';
select public._restaurar_funcion('public._nom_personas(uuid,uuid,int,int,uuid[])', '20261227T1800_dodgvl_lab9b_decidir');
do $$ begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'lab-bajas-al-dia') then perform cron.unschedule('lab-bajas-al-dia'); end if;
  end if;
end $$;
drop trigger if exists trg_lab9b_no_pisar on public.lab_contrato;
drop function if exists public._lab_no_pisar_lo_decidido();
delete from public.conta_acceso_recurso where tipo = 'rpc' and recurso in
  ('lab_contrato_decidir_datos', 'lab_contrato_prorrogar', 'lab_contrato_indefinido', 'lab_contrato_baja', 'lab_decisiones', 'lab_decision_deshacer');
drop function if exists public.lab_contrato_decidir_datos(uuid, date), public.lab_contrato_prorrogar(uuid, date, date, text),
  public.lab_contrato_indefinido(uuid, date, date, text, text), public.lab_contrato_baja(uuid, date, date, text, text),
  public.lab_decisiones(int), public.lab_decision_deshacer(uuid), public.lab_bajas_al_dia(), public._lab_decision_deshacible(uuid),
  public._lab_contrato_para_decidir(uuid, int), public._lab_contrato_maximo(text, text, date);
