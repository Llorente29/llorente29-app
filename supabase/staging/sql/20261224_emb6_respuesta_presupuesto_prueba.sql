-- supabase/staging/sql/20261224_emb6_respuesta_presupuesto_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T0130 (EMB6). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
-- Cambia: conta_crm_presupuesto, conta_enlace_pago_ver, conta_crm_presupuestos, conta_crm_presupuesto_preparar, _emb5_cobrado.
--    1. por transferencia también lleva enlace, en su clave, y el borrador no se puede contestar;
--    2. la página recibe el IBAN solo si se paga por transferencia, y nunca «sin cobro»;
--    3. decir que no: historial con el motivo, aviso, tarea de llamarle, y la ficha no se mueve; dos veces no repite;
--    4. cambia de idea y acepta: se cancela esa tarea y queda la de mirar la transferencia;
--    5. al marcarlo pagado se cierra la tarea, queda aceptado y la página lo dice; ya no se puede contestar;
--    6. con tarjeta: aceptar no pone tarea; pagar sin contestar lo deja aceptado;
--    7. enlaces que no valen, los de otras cosas, los anulados y el tope de cambios.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  em uuid; o uuid; p_n uuid; p_g uuid; r uuid; b jsonb; j jsonb; v_iban text; t text; n int; anon constant text := '{"role": "anon"}'; ella text;
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EMB6: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  ella := jsonb_build_object('sub', yo, 'role', 'authenticated')::text;
  update public.conta_crm_regla set activa = false where account_id = c;
  select t2.company_id, t2.iban into em, v_iban from public.treasury_account t2 join public.company co on co.id = t2.company_id where co.account_id = c and public._emb5_iban(t2.company_id) = t2.iban limit 1;
  if em is null then raise exception 'PRUEBA EMB6: la cuenta A no tiene una empresa con banco.'; end if;
  delete from public.conta_cobro_stripe where company_id = em; delete from public.conta_cobro_redsys where company_id = em; delete from public.conta_crm_canal_buzon where account_id = c;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, conectado_at) values (c, yo, 'asesora.emb6@example.org', 'conectada', now());
  o := public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'emb6', 'Ventas EMB6', '[{"clave": "nuevos", "nombre": "Nuevos"}, {"clave": "pagado", "nombre": "Pagado", "cierre": "ganado"}]');
  select max(s.id::text) filter (where s.clave = 'nuevos'), max(s.id::text) filter (where s.clave = 'pagado') into p_n, p_g from public.conta_crm_paso s join public.conta_crm_embudo e on e.id = s.embudo_id where e.objeto_id = o and e.clave = 'emb6';
  r := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Persona Inventada', 'correo', 'persona.emb6@example.org', 'embudo', 'emb6', 'responsable_id', otro));

  -- 1
  perform set_config('request.jwt.claims', ella, true);
  b := public.conta_crm_presupuesto_preparar(r, em, 'Renta', 7865, 'transferencia');
  if length(b->>'enlace') is distinct from 64 or b->>'token' is not null or b->>'iban' is distinct from v_iban then raise exception 'PRUEBA EMB6 · 1: prepara %.', b; end if;
  begin perform public.conta_crm_presupuesto_responder(b->>'enlace', 'acepta'); raise exception 'PRUEBA EMB6 · 1: se contesta un borrador.'; exception when others then if sqlerrm not like '%ya no se puede contestar%' then raise; end if; end;
  t := 'https://app.sumied.com/pagar.html?t=' || (b->>'enlace');
  begin perform public.conta_crm_presupuesto_mandar((b->>'id')::uuid, array['correo'], 'x', t); raise exception 'PRUEBA EMB6 · 1: sale sin el IBAN.'; exception when others then if sqlerrm not like '%falta el IBAN%' then raise; end if; end;
  perform public.conta_crm_presupuesto_mandar((b->>'id')::uuid, array['correo'], 'x', t || ' IBAN ' || v_iban || ' ' || (b->>'referencia'));

  -- 2
  perform set_config('request.jwt.claims', anon, true);
  j := public.conta_enlace_pago_ver(b->>'enlace');
  if j->>'estado' <> 'abierto' or j->>'forma' <> 'transferencia' or j->'transferencia'->>'iban' is distinct from v_iban or j->>'aceptado' is not null then raise exception 'PRUEBA EMB6 · 2: la página lee %.', j; end if;

  -- 3
  j := public.conta_crm_presupuesto_responder(b->>'enlace', 'rechaza', '  Me parece caro  ');
  if j->>'rechazado' is null or j->>'aceptado' is not null then raise exception 'PRUEBA EMB6 · 3: queda %.', j; end if;
  perform public.conta_crm_presupuesto_responder(b->>'enlace', 'rechaza', 'otra vez');
  if (select count(*) from public.conta_crm_actividad where registro_id = r and datos->>'respuesta' = 'rechaza') <> 1
     or not exists (select 1 from public.conta_crm_actividad where registro_id = r and datos->>'texto' like 'Ha dicho que no le interesa el presupuesto P-%Dice: Me parece caro') then
    raise exception 'PRUEBA EMB6 · 3: el historial dice %.', (select string_agg(datos::text, ' / ') from public.conta_crm_actividad where registro_id = r and tipo = 'sistema'); end if;
  if (select count(*) from public.conta_crm_tarea where registro_id = r and titulo like 'Hablar con Persona Inventada%' and responsable_id = otro and estado = 'pendiente') <> 1 then raise exception 'PRUEBA EMB6 · 3: falta la tarea de llamarle.'; end if;
  if (select paso_id from public.conta_crm_registro where id = r) <> p_n then raise exception 'PRUEBA EMB6 · 3: la ficha se mueve sola.'; end if;

  -- 4
  perform public.conta_crm_presupuesto_responder(b->>'enlace', 'acepta');
  if exists (select 1 from public.conta_crm_tarea where registro_id = r and titulo like 'Hablar con%' and estado <> 'cancelada') or not exists (select 1 from public.conta_crm_tarea where registro_id = r and titulo like 'Mirar si ha llegado la transferencia%' and estado = 'pendiente') then
    raise exception 'PRUEBA EMB6 · 4: las tareas quedan %.', (select string_agg(titulo || ' ' || estado, ' / ') from public.conta_crm_tarea where registro_id = r); end if;
  perform set_config('request.jwt.claims', ella, true);
  j := public.conta_crm_presupuestos(r)->0;
  if j->>'aceptado_at' is null or j->>'rechazado_at' is not null or j->>'rechazo_motivo' is not null then raise exception 'PRUEBA EMB6 · 4: la ficha lee %.', j; end if;

  -- 5
  perform public.conta_crm_presupuesto_pagado((b->>'id')::uuid, 'transferencia');
  if (select estado from public.conta_crm_tarea where registro_id = r and titulo like 'Mirar si ha llegado%') <> 'hecha' then raise exception 'PRUEBA EMB6 · 5: la tarea sigue abierta.'; end if;
  if (select paso_id from public.conta_crm_registro where id = r) <> p_g then raise exception 'PRUEBA EMB6 · 5: pagado y no pasa.'; end if;
  perform set_config('request.jwt.claims', anon, true);
  if public.conta_enlace_pago_ver(b->>'enlace')->>'estado' <> 'cobrada' then raise exception 'PRUEBA EMB6 · 5: la página dice %.', public.conta_enlace_pago_ver(b->>'enlace'); end if;
  begin perform public.conta_crm_presupuesto_responder(b->>'enlace', 'rechaza'); raise exception 'PRUEBA EMB6 · 5: se contesta uno pagado.'; exception when others then if sqlerrm not like '%ya no se puede contestar%' then raise; end if; end;

  -- 6
  insert into public.conta_cobro_stripe (company_id, account_id, stripe_account_id, tarjeta) values (em, c, 'acct_PRUEBAEMB6', 'activo');
  perform set_config('request.jwt.claims', ella, true);
  r := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Otra Inventada', 'correo', 'otra.emb6@example.org', 'embudo', 'emb6', 'responsable_id', otro));
  b := public.conta_crm_presupuesto_preparar(r, em, 'Alta', 5000, 'enlace');
  perform public.conta_crm_presupuesto_mandar((b->>'id')::uuid, array['correo'], 'x', 'https://app.sumied.com/pagar.html?t=' || (b->>'enlace'));
  perform set_config('request.jwt.claims', anon, true);
  j := public.conta_enlace_pago_ver(b->>'enlace');
  if j->>'forma' <> 'enlace' or j->>'transferencia' is not null then raise exception 'PRUEBA EMB6 · 6: con tarjeta la página lee %.', j; end if;
  perform public.conta_crm_presupuesto_responder(b->>'enlace', 'acepta');
  if exists (select 1 from public.conta_crm_tarea where registro_id = r) then raise exception 'PRUEBA EMB6 · 6: aceptar con tarjeta pone una tarea.'; end if;
  for n in 1..9 loop perform public.conta_crm_presupuesto_responder(b->>'enlace', case when n % 2 = 1 then 'rechaza' else 'acepta' end); end loop;
  begin perform public.conta_crm_presupuesto_responder(b->>'enlace', 'acepta'); raise exception 'PRUEBA EMB6 · 7: cambia sin fin.'; exception when others then if sqlerrm not like '%varias veces%' then raise; end if; end;
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  perform public._s01_enlace_cobrar((select id from public.conta_enlace_pago where token = b->>'enlace'), 50, 'tarjeta', 'prueba-emb6', 'stripe', current_date);
  if (select aceptado_at is null or rechazado_at is not null or estado <> 'pagado' from public.conta_crm_presupuesto where id = (b->>'id')::uuid) then raise exception 'PRUEBA EMB6 · 6: pagado y sin aceptar.'; end if;
  if exists (select 1 from public.conta_crm_tarea where registro_id = r and titulo like 'Hablar con%' and estado = 'pendiente') then raise exception 'PRUEBA EMB6 · 6: pagado, y aún toca llamarle.'; end if;

  -- 7
  perform set_config('request.jwt.claims', anon, true);
  begin perform public.conta_crm_presupuesto_responder(repeat('0', 64), 'acepta'); raise exception 'PRUEBA EMB6 · 7: vale un enlace inventado.'; exception when others then if sqlerrm not like '%no existe%' then raise; end if; end;
  begin perform public.conta_crm_presupuesto_responder('corto', 'acepta'); raise exception 'PRUEBA EMB6 · 7: vale un enlace a medias.'; exception when others then if sqlerrm not like '%no está completo%' then raise; end if; end;
  perform set_config('request.jwt.claims', ella, true);
  b := public.conta_crm_presupuesto_preparar(r, em, 'Otro', 4000, 'enlace');
  perform public.conta_crm_presupuesto_mandar((b->>'id')::uuid, array['correo'], 'x', 'https://app.sumied.com/pagar.html?t=' || (b->>'enlace'));
  perform public.conta_crm_presupuesto_sin_efecto((b->>'id')::uuid);
  perform set_config('request.jwt.claims', anon, true);
  begin perform public.conta_crm_presupuesto_responder(b->>'enlace', 'acepta'); raise exception 'PRUEBA EMB6 · 7: se acepta uno sin valor.'; exception when others then if sqlerrm not like '%ya no se puede contestar%' then raise; end if; end;
  if has_function_privilege('anon', 'public._emb6_tarea(uuid,text)', 'execute') or not has_function_privilege('anon', 'public.conta_crm_presupuesto_responder(text,text,text)', 'execute') then raise exception 'PRUEBA EMB6 · 7: los permisos no son los suyos.'; end if;
  raise notice 'PRUEBA EMB6: bien.';
end $$;
rollback;
