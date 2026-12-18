-- supabase/vuelta-atras/20261218T1401_cbv3_cobranza_carta_guardar.down.sql
--
-- CBV3 · Vuelta atrás de la 1401: devuelve conta_crm_cobranza_gestion_guardar a la de la 1030 (del respaldo, byte a byte)
-- y vuelve a poner la restricción de cuatro tipos de la 1030. Antes BORRA las gestiones «carta» (solo marcas del CRM: los
-- avisos enviados siguen en conta_recobro_aviso, de la cuenta A, que no se tocó), porque con ellas la restricción no cabe.
set local lock_timeout = '20s';
select public._restaurar_funcion('public.conta_crm_cobranza_gestion_guardar(uuid,uuid,text,date,uuid,text)', '20261218T1401_cbv3_cobranza_carta_guardar');
delete from public.conta_crm_cobranza_gestion where tipo = 'carta';
alter table public.conta_crm_cobranza_gestion drop constraint if exists conta_crm_cobranza_gestion_tipo_check;
alter table public.conta_crm_cobranza_gestion add constraint conta_crm_cobranza_gestion_tipo_check
  check (tipo in ('promesa', 'justificante', 'confirmado', 'llamada'));
