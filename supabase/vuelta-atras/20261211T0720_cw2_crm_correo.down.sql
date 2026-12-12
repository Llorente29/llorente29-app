-- supabase/vuelta-atras/20261211T0720_cw2_crm_correo.down.sql
--
-- CW2 · La vuelta atrás del correo del CRM: deja el canal como lo dejó la CW1. Quita los buzones (y sus permisos del
-- Vault), las conversaciones de correo con sus mensajes, las columnas nuevas y las funciones nuevas, y devuelve
-- conta_crm_mandar_mensaje, conta_crm_canal_wa_por_enviar y conta_crm_canal_repasar a su texto de la CW1.
-- PARA si hay un buzón conectado con correos ya guardados: eso es trabajo de alguien; primero se desconecta.

do $$ begin
  if to_regclass('public.conta_crm_canal_buzon') is not null then
    if exists (select 1 from public.conta_crm_canal_buzon b where b.estado = 'conectada'
                and exists (select 1 from public.conta_crm_canal_mensaje m where m.buzon_id = b.id)) then
      raise exception 'VUELTA ATRÁS CW2: hay buzones conectados con correos guardados. Desconéctalos antes.';
    end if;
  end if;
end $$;

-- Las tareas de aviso abiertas se quedan (son de la ficha); solo se suelta el enlace.
delete from public.conta_crm_canal_conversacion where canal = 'correo';
delete from vault.secrets where name like 'crm\_correo:%';

drop function if exists public.conta_crm_canal_avisar(interval);
drop function if exists public.conta_crm_canal_correo_resultado(uuid, text, text, text, timestamptz);
drop function if exists public.conta_crm_canal_correo_por_enviar(int);
drop function if exists public._conta_crm_mandar_correo(uuid, text, text);
drop function if exists public.conta_crm_canal_correo_apuntar(uuid, jsonb);
drop function if exists public.conta_crm_canal_buzon_quitar(uuid, text, text);
drop function if exists public.conta_crm_canal_buzon_conectado(uuid, text, text);
drop function if exists public.conta_crm_canal_buzon_secreto(uuid);

alter table public.conta_crm_canal_conversacion drop column if exists aviso_tarea_id;
alter table public.conta_crm_canal_mensaje drop column if exists referencias;
alter table public.conta_crm_canal_mensaje drop column if exists en_respuesta_a;
alter table public.conta_crm_canal_mensaje drop column if exists hilo;
alter table public.conta_crm_canal_mensaje drop column if exists buzon_id;
alter table public.conta_crm_canal_mensaje drop column if exists asunto;
drop table if exists public.conta_crm_canal_buzon;

-- Las tres de la CW1, como eran: del respaldo que guardó la 0720.
select public._restaurar_funcion('public.conta_crm_mandar_mensaje(uuid,text,jsonb,text)', '20261211T0720_cw2_crm_correo');
select public._restaurar_funcion('public.conta_crm_canal_wa_por_enviar(int)', '20261211T0720_cw2_crm_correo');
select public._restaurar_funcion('public.conta_crm_canal_repasar()', '20261211T0720_cw2_crm_correo');
