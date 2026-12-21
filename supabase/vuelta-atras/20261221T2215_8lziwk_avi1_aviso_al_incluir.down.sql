-- supabase/vuelta-atras/20261221T2215_8lziwk_avi1_aviso_al_incluir.down.sql
-- Vuelta atrás de AVI1: quita los doce disparadores y la tabla de paso, y deja las cuatro funciones byte a byte como estaban (de su respaldo).
-- Los avisos ya dados se quedan. Los correos de alta que queden en la cola se quitan (su tipo deja de existir); no hay más datos que perder que
-- las preferencias de «alta».
drop trigger if exists conta_crm_z_alta on public.conta_crm_tarea;
drop trigger if exists conta_crm_z_alta on public.conta_crm_tarea_persona;
drop trigger if exists conta_crm_z_alta on public.conta_crm_tarea_punto;
drop trigger if exists conta_crm_z_alta on public.conta_crm_registro;
drop trigger if exists conta_crm_z_alta on public.conta_crm_cliente_responsable;
drop trigger if exists conta_crm_z_alta on public.conta_crm_canal_conversacion;
drop trigger if exists conta_crm_z_alta on public.conta_crm_chat_miembro;
drop trigger if exists conta_crm_z_alta on public.conta_crm_canal_cola_persona;
drop trigger if exists conta_crm_z_alta on public.conta_crm_canal_cola;
drop trigger if exists conta_crm_z_alta on public.conta_despacho_empresa;
drop trigger if exists conta_crm_z_alta on public.conta_cyn_notificacion;
drop trigger if exists conta_crm_z_alta on public.conta_cobro_aprobador;
drop table if exists public.conta_crm_alta_pendiente;
drop function if exists public._conta_crm_alta_avisar();
drop function if exists public._conta_crm_alta_apuntar();
drop function if exists public.conta_crm_correo_alta_guardar(uuid, boolean);
select public._restaurar_funcion('public._conta_crm_aviso_al_movil()', '20261221T2215_8lziwk_avi1_aviso_al_incluir');
select public._restaurar_funcion('public._conta_crm_correo_poner(uuid,uuid,text,text,text,text)', '20261221T2215_8lziwk_avi1_aviso_al_incluir');
select public._restaurar_funcion('public.conta_crm_correo_ajuste_leer(uuid)', '20261221T2215_8lziwk_avi1_aviso_al_incluir');
select public._restaurar_funcion('public.conta_crm_correo_ajuste_guardar(uuid,jsonb)', '20261221T2215_8lziwk_avi1_aviso_al_incluir');
delete from public.conta_crm_correo_cola where tipo = 'alta';
alter table public.conta_crm_correo_cola drop constraint if exists conta_crm_correo_cola_tipo_check;
alter table public.conta_crm_correo_cola add constraint conta_crm_correo_cola_tipo_check check (tipo in ('resumen', 'vencida'));
alter table public.conta_crm_correo_pref drop column if exists alta;
alter table public.conta_crm_correo_ajuste drop column if exists alta_inmediata;
alter table public.conta_crm_aviso drop column if exists url;
