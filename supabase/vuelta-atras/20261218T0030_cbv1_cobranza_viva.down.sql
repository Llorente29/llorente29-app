-- supabase/vuelta-atras/20261218T0030_cbv1_cobranza_viva.down.sql
--
-- CBV1 · Vuelta atrás de la 0030: quita el pg_cron «conta-crm-cobranza», las funciones nuevas y las dos tablas nuevas.
-- sin prueba con datos: solo quita lo que la 0030 añade (nada de lo que existía cambia).
-- Las tareas de cobranza que ya hubieran nacido se quedan en Tareas como tareas normales (sin su lista), y la plantilla
-- «Cobranza fin de mes» también: son datos del despacho. Los cobros (cuenta A) no se tocaron nunca.
set local lock_timeout = '20s';
do $$
begin
  if to_regclass('cron.job') is not null then
    if exists (select 1 from cron.job where jobname = 'conta-crm-cobranza') then perform cron.unschedule('conta-crm-cobranza'); end if;
  end if;
end $$;
drop function if exists public.conta_crm_cobranza_dia();
drop function if exists public._conta_crm_cobranza_ultimo_habil(date);
drop function if exists public.conta_crm_cobranza_ajuste_guardar(uuid, boolean, integer);
drop function if exists public.conta_crm_cobranza_lista(uuid);
drop function if exists public.conta_crm_cobranza_generar(uuid, text);
drop function if exists public._conta_crm_cobranza_con_deuda(uuid, uuid);
drop function if exists public._conta_crm_cobranza_responsables(uuid);
drop function if exists public._conta_crm_cobranza_plantilla(uuid);
drop table if exists public.conta_crm_cobranza_mes;
drop table if exists public.conta_crm_cobranza_ajuste;
