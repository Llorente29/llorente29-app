-- supabase/vuelta-atras/20261214T1151_crm18_reparto.down.sql
--
-- CRM18 · Vuelta atrás de la 1151: las políticas de lectura de conversaciones y mensajes como las dejó la CRM13
-- (20261213T0740, sacadas de pg_policies de producción el 14/12), fuera los tres disparadores nuevos, las seis funciones
-- como estaban (del respaldo que guardó la 1151, byte a byte) y la comprobación del reparto de antes (las colas «la
-- coge quien llegue primero» pasan a «por turnos»). Después va la de la 1150.

drop policy if exists conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion;
create policy conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) or (select public.current_user_is_admin()));
drop policy if exists conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje;
create policy conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) or (select public.current_user_is_admin()));

drop trigger if exists conta_crm_canal_mensaje_crm18_escribir on public.conta_crm_canal_mensaje;
drop trigger if exists conta_crm_canal_mensaje_crm18_correo on public.conta_crm_canal_mensaje;
drop trigger if exists conta_crm_registro_crm18_cola on public.conta_crm_registro;
drop function if exists public._conta_crm_cola_t_escribir();

select public._restaurar_funcion('public._conta_crm_canal_cola_elegir(uuid)', '20261214T1151_crm18_reparto');
select public._restaurar_funcion('public._conta_crm_canal_wa_repartir(uuid,text)', '20261214T1151_crm18_reparto');
select public._restaurar_funcion('public.conta_crm_canal_wa_inteligente_guardar(uuid,jsonb)', '20261214T1151_crm18_reparto');
select public._restaurar_funcion('public.conta_crm_conversacion_pasar(uuid,uuid,uuid,text)', '20261214T1151_crm18_reparto');
select public._restaurar_funcion('public.conta_crm_conversacion_cambiar(uuid,uuid,text)', '20261214T1151_crm18_reparto');
select public._restaurar_funcion('public._conta_crm_veo(text,uuid)', '20261214T1151_crm18_reparto');

update public.conta_crm_canal_cola set reparto = 'turnos' where reparto = 'libre';
alter table public.conta_crm_canal_cola drop constraint if exists conta_crm_canal_cola_reparto_check;
alter table public.conta_crm_canal_cola add constraint conta_crm_canal_cola_reparto_check check (reparto in ('turnos', 'menos_carga'));
