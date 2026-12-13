-- cambia: public.conta_crm_canal_conversacion · prueba: supabase/staging/sql/20261213_crm13_canal_rapido_prueba.sql
-- cambia: public.conta_crm_canal_mensaje · prueba: supabase/staging/sql/20261213_crm13_canal_rapido_prueba.sql
-- cambia: public.conta_crm_canal_buzon · prueba: supabase/staging/sql/20261213_crm13_canal_rapido_prueba.sql
-- cambia: public.conta_crm_canal_wa · prueba: supabase/staging/sql/20261213_crm13_canal_rapido_prueba.sql
--
-- CRM13 · La bandeja vuelve a abrir: las políticas de lectura de los canales, de la forma rápida.
--
-- Por qué: en producción (13/12) conta_crm_canal_bandeja tardaba 12 s con un usuario normal (875 conversaciones y
-- 21.441 mensajes de QBO, la mayoría traídos de los chats de Bitrix24) y la base la cortaba a los 8 s
-- (57014 statement timeout): ni la Bandeja ni Hoy abrían. Sin la política, 0,08 s. La política llamaba a
-- belongs_to_account(account_id) fila a fila (security definer, no se puede «subir» como InitPlan); el núcleo del CRM
-- ya usa la forma que se calcula una sola vez por consulta (CRM01): account_id = any((select ...)::uuid[]).
--
-- Mismo significado que belongs_to_account: la persona ve las filas de sus cuentas, y el administrador de Sumied
-- (current_user_is_admin) todas. Solo cambian las cuatro políticas de LECTURA; escribir sigue igual (lo hace el
-- servidor). Medido en producción, de solo lectura, con la condición nueva: 16 ms.

drop policy if exists conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion;
create policy conta_crm_canal_conversacion_leer on public.conta_crm_canal_conversacion for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) or (select public.current_user_is_admin()));

drop policy if exists conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje;
create policy conta_crm_canal_mensaje_leer on public.conta_crm_canal_mensaje for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) or (select public.current_user_is_admin()));

drop policy if exists conta_crm_canal_buzon_leer on public.conta_crm_canal_buzon;
create policy conta_crm_canal_buzon_leer on public.conta_crm_canal_buzon for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) or (select public.current_user_is_admin()));

drop policy if exists conta_crm_canal_wa_leer on public.conta_crm_canal_wa;
create policy conta_crm_canal_wa_leer on public.conta_crm_canal_wa for select to authenticated
  using (account_id = any ((select public.current_user_account_ids())::uuid[]) or (select public.current_user_is_admin()));
