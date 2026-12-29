-- supabase/staging/sql/20261229_chb3_dos_usuarios_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CHB3: public.conta_bitrix_directos_de(uuid,text,boolean) y
-- public.conta_bitrix_julios_medir(uuid,text). Todo en ROLLBACK. Cuenta A de la semilla C01.
--   1 · Dos «Julio» sin unir: no se enciende. 2 · Unidos: se enciende en el que se queda, sea de cuál sea la conexión.
--   3 · Con la conexión de otra persona, nunca. 4 · La medida da lo de los dos y no la alcanza un usuario.
begin;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; e jsonb;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CHB3: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.user_profiles set display_name = 'Persona ' || right(user_id::text, 2) where account_id = a;
  update public.user_profiles set active = true, role = 'admin', display_name = 'Julio Inventado' where account_id = a and user_id in (a1, a6);
  update public.user_profiles set active = true, role = 'admin' where account_id = a and user_id = a7;
  insert into public.conta_crm_persona (account_id, user_id) values (a, a1), (a, a6), (a, a7) on conflict do nothing;
  update public.conta_crm_persona set baja_at = null, bitrix_id = null where account_id = a;
  update public.conta_crm_persona set bitrix_id = case user_id when a6 then '9906' when a7 then '9907' end where account_id = a and user_id in (a6, a7);
  delete from public.conta_crm_usuario_unido where account_id = a;
  insert into public.conta_bitrix_chats_ajuste (account_id) values (a) on conflict do nothing;
  update public.conta_bitrix_chats_ajuste set directos_de = null where account_id = a;

  e := public.conta_bitrix_directos_de(a, '9906', true);
  if (e ->> 'la_conexion_es_de_un_julio')::int <> 1 or (e ->> 'la_conexion_es_de_julio')::int <> 0 or (e ->> 'cuantos_julios_sin_unir')::int <> 2
     or (select directos_de from public.conta_bitrix_chats_ajuste where account_id = a) is not null then raise exception 'CHB3 · 1: %', e; end if;
  insert into public.conta_crm_usuario_unido (account_id, user_id, unido_a) values (a, a6, a1);
  e := public.conta_bitrix_directos_de(a, '9907', true);
  if (e ->> 'la_conexion_es_de_julio')::int <> 0 or (select directos_de from public.conta_bitrix_chats_ajuste where account_id = a) is not null then raise exception 'CHB3 · 3: %', e; end if;
  e := public.conta_bitrix_directos_de(a, '9906', true);
  if (e ->> 'la_conexion_es_de_julio')::int <> 1 or (select directos_de from public.conta_bitrix_chats_ajuste where account_id = a) is distinct from a1 then raise exception 'CHB3 · 2: %', e; end if;
  e := public.conta_bitrix_julios_medir(a, '9906');
  if (select count(*) from jsonb_object_keys(e)) <> 32 or (e ->> 'julio1_es_el_de_la_conexion')::int + (e ->> 'julio2_es_el_de_la_conexion')::int <> 1
     or (e ->> 'julio1_unido_a_otro')::int + (e ->> 'julio2_unido_a_otro')::int <> 1 then raise exception 'CHB3 · 4: %', e; end if;
  if has_function_privilege('authenticated', 'public.conta_bitrix_julios_medir(uuid,text)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_bitrix_directos_de(uuid,text,boolean)', 'execute') then raise exception 'CHB3 · 4: lo alcanza un usuario'; end if;
  raise notice 'CHB3 · los 4 pasos, bien.';
end $$;
rollback;
