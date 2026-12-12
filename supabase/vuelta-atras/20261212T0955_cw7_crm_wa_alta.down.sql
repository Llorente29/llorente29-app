-- Vuelta atrás de 20261212T0955_cw7_crm_wa_alta: quita lo que añadió (funciones y columnas) y las claves que guardó en
-- el Vault (crm_wa:<número>:token y :pin de los números conectados por el alta guiada). Los números y los mensajes
-- se quedan; un número conectado por el alta queda apagado (sin su clave no puede mandar).
update public.conta_crm_canal_wa set estado = 'apagado', cambiado_at = now() where conectado_at is not null and estado = 'conectado';
delete from vault.secrets where name like 'crm_wa:%:token' or name like 'crm_wa:%:pin';
drop function if exists public.conta_crm_canal_wa_apuntar_app(uuid, jsonb, jsonb);
drop function if exists public.conta_crm_canal_wa_apagar(uuid, uuid);
drop function if exists public.conta_crm_canal_wa_historial_pedido(uuid, text);
drop function if exists public.conta_crm_canal_wa_conectar(uuid, text, text, text, text, boolean, text, uuid, text);
alter table public.conta_crm_canal_wa drop column if exists permiso_caduca_at;
alter table public.conta_crm_canal_wa drop column if exists aviso;
alter table public.conta_crm_canal_wa drop column if exists historial_pedido_at;
alter table public.conta_crm_canal_wa drop column if exists conectado_at;
alter table public.conta_crm_canal_wa drop column if exists conectado_por;
alter table public.conta_crm_canal_wa drop column if exists coexistencia;
alter table public.conta_crm_canal_wa drop column if exists business_id;
