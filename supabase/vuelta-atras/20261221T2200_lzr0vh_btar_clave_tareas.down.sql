-- BTAR · Vuelta atrás de la 2200: fuera la clave de tareas (también de Vault), sus funciones y sus columnas.
-- autorizo: solo quita lo que añadió la 2200 (conta_crm.tareas_*); la clave se vuelve a pegar.
delete from vault.secrets s using public.conta_crm c where s.id = c.tareas_ref and s.name = 'conta_crm:bitrix24:' || c.account_id::text || ':tareas';
drop function if exists public.conta_crm_tareas_clave_secreto(uuid);
drop function if exists public.conta_crm_tareas_clave_estado(uuid);
drop function if exists public.conta_crm_tareas_clave_quitar(uuid);
drop function if exists public.conta_crm_tareas_clave_guardar(uuid, text, jsonb, text);
alter table public.conta_crm drop column if exists tareas_permisos;
alter table public.conta_crm drop column if exists tareas_at;
alter table public.conta_crm drop column if exists tareas_por_name;
alter table public.conta_crm drop column if exists tareas_ref;
