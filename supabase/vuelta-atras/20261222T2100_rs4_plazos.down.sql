-- supabase/vuelta-atras/20261222T2100_rs4_plazos.down.sql
-- Vuelta atrás de RS4: las cuatro funciones, byte a byte como estaban, y fuera lo que la 2100 añadió. Los planes dados se pierden.
-- Con un plan que frena, quitarlo volvería a reclamar el importe entero: se para y lo mira una persona.
do $$ begin
  if to_regclass('public.conta_recobro_plan') is not null and exists (select 1 from public.conta_recobro_plan p where public._conta_recobro_plan_freno(p.company_id, p.party_id) is not null) then
    raise exception 'RS4: hay planes de pago que frenan el recobro. Ciérralos o regístralos antes de la vuelta atrás.';
  end if;
end $$;
select public._restaurar_funcion('public._conta_portal_devueltos(uuid,uuid)', '20261222T2100_rs4_plazos');
select public._restaurar_funcion('public.conta_portal_avisos_pendientes(integer)', '20261222T2100_rs4_plazos');
select public._restaurar_funcion('public._conta_recobro_auto_motivo(uuid)', '20261222T2100_rs4_plazos');
select public._restaurar_funcion('public._conta_recibo_devuelto_opciones(uuid)', '20261222T2100_rs4_plazos');
drop trigger if exists conta_enlace_pago_plazos on public.conta_enlace_pago;
drop function if exists public._conta_recobro_enlace_plazos();
drop function if exists public._conta_recobro_plan_anular_enlaces(uuid, uuid);
drop function if exists public.conta_recobro_plan_pago_quitar(uuid);
drop trigger if exists conta_recobro_aviso_plazos on public.conta_recobro_aviso;
drop trigger if exists conta_recobro_suspension_plazos on public.conta_recobro_suspension;
drop function if exists public._conta_recobro_envio_plazos();
drop function if exists public.conta_recobro_plazos_ajuste(uuid, boolean, integer, integer, integer);
drop function if exists public.conta_recobro_plan_total(uuid);
drop function if exists public.conta_recobro_planes(uuid);
drop function if exists public.conta_recobro_plan_cerrar(uuid, text, boolean);
drop function if exists public.conta_recobro_plan_pago_apuntar(uuid, integer, date);
drop function if exists public.conta_recobro_plan_crear(uuid, jsonb, text);
drop function if exists public._conta_recobro_plan_freno(uuid, uuid);
drop function if exists public._conta_recobro_plan_como_va(uuid);
drop table if exists public.conta_recobro_plan_pago;
drop table if exists public.conta_recobro_plan;
alter table public.conta_recobro_ajuste drop column if exists plazos_por;
alter table public.conta_recobro_ajuste drop column if exists plazos_at;
alter table public.conta_recobro_ajuste drop column if exists plazos_al_anio;
alter table public.conta_recobro_ajuste drop column if exists plazos_min_cent;
alter table public.conta_recobro_ajuste drop column if exists plazos_max;
alter table public.conta_recobro_ajuste drop column if exists plazos;
