-- Vuelta atrás de 20261229T1000_pfqogm_chb6_clave_de_los_directos: se borra la clave (también de Vault) y se quitan sus columnas y funciones. Lo ya copiado se queda.
-- sin prueba con datos: lo que quita es de esta tanda; su prueba guarda y quita una clave inventada.
update public.conta_bitrix_chats_ajuste set directos_de = null where directos_ref is not null;
delete from vault.secrets s using public.conta_bitrix_chats_ajuste a where s.id = a.directos_ref and s.name = 'conta_crm:bitrix24:' || a.account_id::text || ':directos';
drop function if exists public.conta_bitrix_directos_secreto(uuid);
drop function if exists public.conta_bitrix_directos_mio(uuid);
drop function if exists public.conta_bitrix_directos_quitar(uuid);
drop function if exists public.conta_bitrix_directos_guardar(uuid, uuid, text, text);
alter table public.conta_bitrix_chats_ajuste drop column if exists directos_ref;
alter table public.conta_bitrix_chats_ajuste drop column if exists directos_bitrix;
alter table public.conta_bitrix_chats_ajuste drop column if exists directos_at;
