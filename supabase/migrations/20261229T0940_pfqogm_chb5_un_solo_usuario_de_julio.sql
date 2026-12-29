-- supabase/migrations/20261229T0940_pfqogm_chb5_un_solo_usuario_de_julio.sql
--
-- CHB5 · Los dos usuarios de Julio, en uno (Julio, 29/12: «son míos», y «Sí, une y desactiva el viejo»). Rama claude/project-thread-pfqogm.
--   · Los une por el camino de la pantalla, conta_crm_reparto_unir_usuarios, en nombre del usuario que se queda y solo en esta transacción
--     (el patrón de la 20261223T2130).
--   · Desactiva el viejo SOLO en este despacho (user_profiles.active). Ni se borra ni se toca en sus otras cuentas.
-- Guardas (si una falla, para y no deja nada): son exactamente dos; el que se queda ha entrado en los últimos dos días y ya tiene otro unido;
-- el viejo lleva más de 30 días sin entrar, no tiene ninguna tarea, ficha, cliente, conversación ni usuario de Bitrix24, y no administra
-- la plataforma (desactivarlo aquí no le quitaría la entrada).
-- No crea ni cambia ningún objeto. Sin ese despacho (staging) o si ya están unidos, no hace nada. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261229T0940_pfqogm_chb5_un_solo_usuario_de_julio.down.sql

do $$
declare
  c constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_todos uuid[]; v_bueno uuid; v_viejo uuid; v_claims text; v_activa text; v_n int;
begin
  if not exists (select 1 from public.accounts where id = c) then raise notice 'CHB5: no está ese despacho; nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_crm_usuario_unido x where x.account_id = c and x.recuento ->> 'tanda' = '20261229T0940_pfqogm_chb5_un_solo_usuario_de_julio') then
    raise notice 'CHB5: ya están unidos.'; return;
  end if;
  select array_agg(p.user_id order by u.last_sign_in_at desc nulls last) into v_todos
    from public.user_profiles p join auth.users u on u.id = p.user_id
   where p.account_id = c and p.active and p.role = 'admin' and public._conta_crm_persona_nombre(c, p.user_id) ~* '^\s*julio\M';
  if coalesce(cardinality(v_todos), 0) <> 2 then raise exception 'CHB5: no son dos, son %. No se toca nada.', coalesce(cardinality(v_todos), 0); end if;
  v_bueno := v_todos[1]; v_viejo := v_todos[2];
  if not exists (select 1 from auth.users u where u.id = v_bueno and u.last_sign_in_at > now() - interval '2 days')
     or not exists (select 1 from public.conta_crm_usuario_unido x where x.account_id = c and x.unido_a = v_bueno) then
    raise exception 'CHB5: el que se queda no es el que se midió. No se toca nada.';
  end if;
  if exists (select 1 from auth.users u where u.id = v_viejo and u.last_sign_in_at > now() - interval '30 days')
     or exists (select 1 from public.conta_crm_tarea t where t.account_id = c and t.responsable_id = v_viejo)
     or exists (select 1 from public.conta_crm_registro r where r.account_id = c and r.responsable_id = v_viejo)
     or exists (select 1 from public.conta_crm_cliente_responsable r where r.account_id = c and r.user_id = v_viejo)
     or exists (select 1 from public.conta_crm_canal_conversacion r where r.account_id = c and r.responsable = v_viejo)
     or exists (select 1 from public.conta_crm_persona r where r.account_id = c and r.user_id = v_viejo and (r.baja_at is null or r.bitrix_id is not null))
     or exists (select 1 from public.conta_crm_bitrix_usuario r where r.account_id = c and r.user_id = v_viejo) then
    raise exception 'CHB5: el viejo ya no está vacío, o ha vuelto a entrar. No se toca nada.';
  end if;
  if exists (select 1 from public.platform_admins a where a.user_id = v_viejo and a.active) then
    raise exception 'CHB5: el viejo administra la plataforma. No se toca nada.';
  end if;

  v_claims := current_setting('request.jwt.claims', true); v_activa := current_setting('folvy.cuenta_activa', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_bueno, 'role', 'authenticated')::text, true);
  perform set_config('folvy.cuenta_activa', v_bueno::text || ':' || c::text, true);
  perform public.conta_crm_reparto_unir_usuarios(c, v_viejo, v_bueno);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  perform set_config('folvy.cuenta_activa', coalesce(v_activa, ''), true);

  update public.conta_crm_usuario_unido x set recuento = coalesce(x.recuento, '{}') || jsonb_build_object('tanda', '20261229T0940_pfqogm_chb5_un_solo_usuario_de_julio')
   where x.account_id = c and x.user_id = v_viejo and x.unido_a = v_bueno;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'CHB5: no han quedado unidos.'; end if;
  update public.user_profiles p set active = false where p.account_id = c and p.user_id = v_viejo and p.active;
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'CHB5: no se ha desactivado uno, sino %.', v_n; end if;
end $$;
