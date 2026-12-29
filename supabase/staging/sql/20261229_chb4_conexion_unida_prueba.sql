-- supabase/staging/sql/20261229_chb4_conexion_unida_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CHB4: public.conta_bitrix_directos_de(uuid,text,boolean). Todo en ROLLBACK.
-- Cuenta A de la semilla C01.
--   1 · La conexión de otra persona no vale. 2 · La de un usuario unido al de Julio, sí, y enciende el de Julio.
--   3 · Con otro «Julio» sin unir, tampoco.
begin;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a';
        a1 constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; e jsonb; v uuid;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CHB4: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.user_profiles set display_name = 'Persona ' || right(user_id::text, 2) where account_id = a;
  update public.user_profiles set active = true, role = 'admin' where account_id = a and user_id in (a1, a6, a7);
  update public.user_profiles set display_name = 'Julio Inventado' where account_id = a and user_id = a6;
  insert into public.conta_crm_persona (account_id, user_id) values (a, a1), (a, a6), (a, a7) on conflict do nothing;
  update public.conta_crm_persona set baja_at = null, bitrix_id = null where account_id = a;
  update public.conta_crm_persona set bitrix_id = '9907' where account_id = a and user_id = a7;
  delete from public.conta_crm_usuario_unido where account_id = a;
  insert into public.conta_bitrix_chats_ajuste (account_id) values (a) on conflict do nothing;
  update public.conta_bitrix_chats_ajuste set directos_de = null where account_id = a;

  e := public.conta_bitrix_directos_de(a, '9907', true);
  select directos_de into v from public.conta_bitrix_chats_ajuste where account_id = a;
  if (e ->> 'la_conexion_es_de_julio')::int <> 0 or (e ->> 'la_conexion_es_de_uno_unido_a_julio')::int <> 0 or v is not null then raise exception 'CHB4 · 1: %', e; end if;
  insert into public.conta_crm_usuario_unido (account_id, user_id, unido_a) values (a, a7, a6);
  update public.user_profiles set display_name = 'Julio Segundo' where account_id = a and user_id = a1;
  e := public.conta_bitrix_directos_de(a, '9907', true);
  select directos_de into v from public.conta_bitrix_chats_ajuste where account_id = a;
  if (e ->> 'la_conexion_es_de_julio')::int <> 0 or (e ->> 'la_conexion_es_de_uno_unido_a_julio')::int <> 1 or v is not null then raise exception 'CHB4 · 3: %', e; end if;
  update public.user_profiles set display_name = 'Persona a1' where account_id = a and user_id = a1;
  e := public.conta_bitrix_directos_de(a, '9907', true);
  select directos_de into v from public.conta_bitrix_chats_ajuste where account_id = a;
  if (e ->> 'la_conexion_es_de_julio')::int <> 1 or v is distinct from a6 then raise exception 'CHB4 · 2: %', e; end if;
  raise notice 'CHB4 · los 3 pasos, bien.';
end $$;
rollback;
