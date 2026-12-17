-- cambia: public.conta_crm_canal_personas · prueba: supabase/staging/sql/20261217_crmrepb_invitar_unir_prueba.sql
-- cambia: public._conta_crm_bitrix_usuario_de · prueba: supabase/staging/sql/20261217_crmrepb_invitar_unir_prueba.sql
--
-- supabase/migrations/20261217T2335_crmrepb_unidos_en_caliente.sql
--
-- CRMREP · PR B · Lo que CAMBIA EN CALIENTE para que un usuario unido (conta_crm_usuario_unido, de la 2330) deje de salir.
-- Va justo después de la 2330. Separada para que staging reciba de verdad la 2330 desde la rama y esta solo en ROLLBACK.
-- CAMBIA EN CALIENTE (misma firma, respaldadas antes; la vuelta atrás las restaura):
--   · conta_crm_canal_personas (CW6): las personas a las que se asigna en la Bandeja ya no incluyen a los unidos.
--   · _conta_crm_bitrix_usuario_de (PR A, 2230): si el usuario de Sumied que casa con uno de Bitrix24 se unió a otro, vale
--     el otro (así la copia de cada 5 minutos no devuelve las fichas al unido).
-- Sin filas en conta_crm_usuario_unido (hoy, ninguna) las dos dan lo mismo que antes. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261217T2335_crmrepb_unidos_en_caliente.down.sql

-- ── 1 · La Bandeja no ofrece a los unidos (misma firma) ────────────────────────────────────────────────────────────
select public._respaldar_funcion('public.conta_crm_canal_personas(uuid)', '20261217T2335_crmrepb_unidos_en_caliente');
create or replace function public.conta_crm_canal_personas(p_cuenta uuid)
returns table (user_id uuid, nombre text, correo text)
language sql stable security definer set search_path = public as $$
  select p.user_id, coalesce(nullif(btrim(p.display_name), ''), u.email::text), lower(u.email::text)
    from public.user_profiles p join auth.users u on u.id = p.user_id
   where p.account_id = p_cuenta and p.active is true and p.suspended_at is null
     and (auth.uid() is null or public.belongs_to_account(p_cuenta))
     and not exists (select 1 from public.conta_crm_usuario_unido x where x.account_id = p_cuenta and x.user_id = p.user_id)
   order by 2
$$;

-- ── 2 · El emparejamiento con Bitrix24 sigue la unión (misma firma) ────────────────────────────────────────────────
select public._respaldar_funcion('public._conta_crm_bitrix_usuario_de(uuid,text,text)', '20261217T2335_crmrepb_unidos_en_caliente');
create or replace function public._conta_crm_bitrix_usuario_de(p_cuenta uuid, p_bitrix text, p_correo text) returns uuid
language sql stable security definer set search_path = public, auth as $$
  select public._conta_crm_unido_final(p_cuenta, coalesce(
    (select p.user_id from public.conta_crm_persona p
      where p.account_id = p_cuenta and p.bitrix_id = p_bitrix and p.user_id is not null and p.baja_at is null
        and public._conta_crm_usuario_activo(p_cuenta, p.user_id)
      order by p.creado_at limit 1),
    (select min(pr.user_id::text)::uuid from public.user_profiles pr join auth.users u on u.id = pr.user_id
      where pr.account_id = p_cuenta and lower(u.email) = lower(nullif(btrim(p_correo), ''))
     having count(distinct pr.user_id) = 1)))
$$;
