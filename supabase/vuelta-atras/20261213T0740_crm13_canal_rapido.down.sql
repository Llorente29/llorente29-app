-- Vuelta atrás del CRM13: las cuatro políticas de lectura de los canales, como las dejó la CW1 (belongs_to_account).
drop policy if exists conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion;
create policy conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje;
create policy conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists conta_crm_canal_buzon_leer on public.conta_crm_canal_buzon;
create policy conta_crm_canal_buzon_leer on public.conta_crm_canal_buzon for select to authenticated using (public.belongs_to_account(account_id));
drop policy if exists conta_crm_canal_wa_leer on public.conta_crm_canal_wa;
create policy conta_crm_canal_wa_leer on public.conta_crm_canal_wa for select to authenticated using (public.belongs_to_account(account_id));
