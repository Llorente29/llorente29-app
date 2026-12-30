-- supabase/staging/sql/20261229_chb6_clave_directos_prueba.sql
--
-- SOLO STAGING (y la base local del W09). Prueba del CHB6: public.conta_bitrix_directos_guardar(uuid,uuid,text,text),
-- public.conta_bitrix_directos_mio(uuid), public.conta_bitrix_directos_quitar(uuid) y public.conta_bitrix_directos_secreto(uuid).
-- Todo en ROLLBACK. Cuenta A de la semilla C01, con claves inventadas.
--   1 · La de otra persona, la de otro portal o la de quien no está unido a nadie no se guardan.
--   2 · La propia sí, sin mover la de las tareas. 3 · Cada uno ve solo lo suyo, y otro no la quita ni la pisa. 4 · Al quitarla se borra de Vault.
begin;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; a6 constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
        a7 constant uuid := 'c01a0000-0000-4000-8000-0000000000a7'; v_mal int := 0; v_t uuid; r record;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001')) then
    raise exception 'PRUEBA CHB6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.user_profiles set active = true, role = 'admin', suspended_at = null where account_id = a and user_id in (a6, a7);
  insert into public.conta_crm (account_id, crm, entorno, portal, conectada_at, conectada_por_name) values (a, 'bitrix24', 'pruebas', 'portal.example', now(), 'Prueba') on conflict do nothing;
  update public.conta_crm set portal = 'portal.example' where account_id = a and crm = 'bitrix24';
  insert into public.conta_crm_persona (account_id, user_id) values (a, a6), (a, a7) on conflict do nothing;
  update public.conta_crm_persona set baja_at = null, bitrix_id = null where account_id = a;
  update public.conta_crm_persona set bitrix_id = case user_id when a6 then '9906' else '9907' end where account_id = a and user_id in (a6, a7);
  delete from public.conta_crm_usuario_unido where account_id = a;
  delete from public.conta_bitrix_chats_ajuste where account_id = a;
  select tareas_ref into v_t from public.conta_crm where account_id = a and crm = 'bitrix24';

  for r in select * from (values ('https://portal.example/rest/9907/claveinventada/', '9907'), ('https://otro.example/rest/9906/claveinventada/', '9906'),
                                 ('https://portal.example/rest/9999/claveinventada/', '9999')) v(u, b) loop
    begin perform public.conta_bitrix_directos_guardar(a, a6, r.u, r.b); v_mal := v_mal + 1; exception when sqlstate '22023' then null; end;
  end loop;
  if v_mal <> 0 then raise exception 'CHB6 · 1: se han guardado %', v_mal; end if;
  perform public.conta_bitrix_directos_guardar(a, a6, 'https://portal.example/rest/9906/claveinventada/', '9906');
  if public.conta_bitrix_directos_secreto(a) is distinct from 'https://portal.example/rest/9906/claveinventada/'
     or (select directos_de from public.conta_bitrix_chats_ajuste where account_id = a) <> a6 or (select encendido from public.conta_bitrix_chats_ajuste where account_id = a)
     or (select tareas_ref from public.conta_crm where account_id = a and crm = 'bitrix24') is distinct from v_t then raise exception 'CHB6 · 2'; end if;
  begin perform public.conta_bitrix_directos_guardar(a, a7, 'https://portal.example/rest/9907/claveinventada/', '9907'); v_mal := 1; exception when unique_violation then null; end;
  if v_mal <> 0 then raise exception 'CHB6 · 3: otra persona la ha pisado'; end if;
  if has_function_privilege('authenticated', 'public.conta_bitrix_directos_secreto(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.conta_bitrix_directos_guardar(uuid,uuid,text,text)', 'execute')
     or has_function_privilege('anon', 'public.conta_bitrix_directos_mio(uuid)', 'execute')
     or has_function_privilege('anon', 'public.conta_bitrix_directos_quitar(uuid)', 'execute') then raise exception 'CHB6 · 3: permisos de más'; end if;
end $$;
set local role authenticated;
do $$
declare a constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; e jsonb;
begin
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a7","role":"authenticated"}', true);
  e := public.conta_bitrix_directos_mio(a);
  if (e ->> 'clave')::boolean or not (e ->> 'ocupado')::boolean or e ->> 'cuando' is not null or e::text like '%claveinventada%' then raise exception 'CHB6 · 3: %', e; end if;
  perform public.conta_bitrix_directos_quitar(a);
  perform set_config('request.jwt.claims', '{"sub":"c01a0000-0000-4000-8000-0000000000a6","role":"authenticated"}', true);
  e := public.conta_bitrix_directos_mio(a);
  if not (e ->> 'clave')::boolean or (e ->> 'ocupado')::boolean or e::text like '%claveinventada%' then raise exception 'CHB6 · 3: la ha quitado otro, %', e; end if;
  perform public.conta_bitrix_directos_quitar(a);
  if (public.conta_bitrix_directos_mio(a) ->> 'clave')::boolean then raise exception 'CHB6 · 4: sigue'; end if;
end $$;
reset role;
do $$ begin
  if exists (select 1 from vault.secrets where name = 'conta_crm:bitrix24:c01a0000-0000-4000-8000-00000000000a:directos') then raise exception 'CHB6 · 4: sigue en Vault'; end if;
  raise notice 'CHB6 · los 4 pasos, bien.';
end $$;
rollback;
