-- supabase/staging/sql/20261224_emb5_presupuesto_prueba.sql
--
-- SOLO STAGING. Prueba de la 20261224T0030 (EMB5). Todo en una transacción con ROLLBACK, con la cuenta A de las semillas (c01a…).
--    1. las formas: con tarjeta, enlace; sin ella, transferencia con su IBAN;
--    2. preparar no manda nada, y volver a preparar deja el mismo borrador (y cambia el enlace si cambia el importe);
--    3. mandar exige el enlace en el mensaje, sale lo que se ha visto, cambia el importe y el paso; sin correo no sale nada;
--    4. el enlace: ver, datos, y cobrar pasa la ficha a su paso ganado, con su rastro, su aviso y la tarea de la factura;
--    5. un segundo aviso del mismo pago no repite nada;
--    6. uno nuevo anula el anterior; pagar el anulado se apunta y se avisa, sin mover la ficha;
--    7. a mano, por transferencia; y quitarlo;
--    8. otra cuenta no puede; el servidor no manda.
begin;
do $$
declare
  c constant uuid := 'c01a0000-0000-4000-8000-00000000000a'; yo constant uuid := 'c01a0000-0000-4000-8000-0000000000a1'; otro constant uuid := 'c01a0000-0000-4000-8000-0000000000a6';
  em uuid; o uuid; p_n uuid; p_e uuid; p_g uuid; r uuid; r2 uuid; b jsonb; b2 jsonb; j jsonb; x text; n int; v_iban text; ajeno constant uuid := 'c01b0000-0000-4000-8000-0000000000f9';
begin
  if exists (select 1 from public.accounts where id in ('51ad1792-6629-4ef7-833a-b57b09a86710', '00000000-0000-0000-0000-000000000001', 'f4e8032d-510a-4e57-914c-4b67732d8655')) then
    raise exception 'PRUEBA EMB5: esta base tiene cuentas de producción. No se toca nada.';
  end if;
  update public.conta_crm_regla set activa = false where account_id = c;
  select t.company_id, t.iban into em, v_iban from public.treasury_account t join public.company co on co.id = t.company_id
   where co.account_id = c and public._emb5_iban(t.company_id) = t.iban limit 1;
  if em is null then raise exception 'PRUEBA EMB5: la cuenta A no tiene una empresa con banco.'; end if;
  delete from public.conta_cobro_stripe where company_id = em; delete from public.conta_cobro_redsys where company_id = em;
  delete from public.conta_crm_canal_buzon where account_id = c;
  insert into public.conta_crm_canal_buzon (account_id, user_id, correo, estado, conectado_at) values (c, yo, 'asesora.emb5@example.org', 'conectada', now());

  o := public.conta_crm_crear_objeto(c, 'prospecto', 'Prospecto', 'Prospectos');
  perform public.conta_crm_crear_embudo(c, 'prospecto', 'emb5', 'Ventas EMB5', '[{"clave": "nuevos", "nombre": "Nuevos"}, {"clave": "propuesta_enviada", "nombre": "Propuesta enviada"}, {"clave": "pagado", "nombre": "Pagado", "cierre": "ganado"}]');
  select max(s.id::text) filter (where s.clave = 'nuevos'), max(s.id::text) filter (where s.clave = 'propuesta_enviada'), max(s.id::text) filter (where s.clave = 'pagado')
    into p_n, p_e, p_g from public.conta_crm_paso s join public.conta_crm_embudo e on e.id = s.embudo_id where e.objeto_id = o and e.clave = 'emb5';
  r := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Persona Inventada', 'correo', 'persona.emb5@example.org', 'embudo', 'emb5', 'responsable_id', otro));
  r2 := public.conta_crm_crear_registro(c, 'prospecto', jsonb_build_object('titulo', 'Sin Correo Inventada', 'embudo', 'emb5', 'responsable_id', yo));
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);

  -- 1
  select f into j from jsonb_array_elements(public.conta_crm_presupuesto_formas(c)) f where f->>'id' = em::text;
  if (j->>'enlace')::boolean or j->>'iban' is distinct from v_iban then raise exception 'PRUEBA EMB5 · 1: sin tarjeta, las formas dicen %.', j; end if;
  begin perform public.conta_crm_presupuesto_preparar(r, em, 'Renta', 6000, 'enlace'); raise exception 'PRUEBA EMB5 · 1: deja preparar un enlace sin tarjeta.';
  exception when others then if sqlerrm not like '%aún no cobra con enlace%' then raise; end if; end;
  insert into public.conta_cobro_stripe (company_id, account_id, stripe_account_id, tarjeta) values (em, c, 'acct_PRUEBAEMB5', 'activo');
  select f into j from jsonb_array_elements(public.conta_crm_presupuesto_formas(c)) f where f->>'id' = em::text;
  if not (j->>'enlace')::boolean or j->'metodos' <> '["tarjeta"]' then raise exception 'PRUEBA EMB5 · 1: con tarjeta, las formas dicen %.', j; end if;

  -- 2
  b := public.conta_crm_presupuesto_preparar(r, em, 'Declaración de la renta', 6000, 'enlace');
  b2 := public.conta_crm_presupuesto_preparar(r, em, 'Declaración de la renta', 6000, 'enlace');
  if b <> b2 or length(b->>'token') <> 64 then raise exception 'PRUEBA EMB5 · 2: % y luego %.', b, b2; end if;
  b2 := public.conta_crm_presupuesto_preparar(r, em, 'Declaración de la renta', 12100, 'enlace');
  if b2->>'id' <> b->>'id' or b2->>'referencia' <> b->>'referencia' or b2->>'token' = b->>'token' then raise exception 'PRUEBA EMB5 · 2: al cambiar el importe queda %.', b2; end if;
  if public.conta_enlace_pago_ver(b->>'token')->>'estado' <> 'anulado' then raise exception 'PRUEBA EMB5 · 2: el enlace del importe anterior sigue vivo.'; end if;
  if exists (select 1 from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion v on v.id = m.conversacion_id where v.registro_id = r) then raise exception 'PRUEBA EMB5 · 2: preparar ha mandado algo.'; end if;
  b := b2;

  -- 3
  begin perform public.conta_crm_presupuesto_mandar((b->>'id')::uuid, array['correo'], 'Tu presupuesto', 'Sin enlace', p_e); raise exception 'PRUEBA EMB5 · 3: sale sin el enlace.';
  exception when others then if sqlerrm not like '%falta el enlace%' then raise; end if; end;
  begin perform public.conta_crm_presupuesto_mandar((b->>'id')::uuid, array['correo', 'whatsapp'], 'Tu presupuesto', 'Págalo: https://app.sumied.com/pagar.html?t=' || (b->>'token'), p_e); raise exception 'PRUEBA EMB5 · 3: sale por WhatsApp sin teléfono.';
  exception when others then if sqlerrm like 'PRUEBA%' then raise; end if; end;
  if exists (select 1 from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion v on v.id = m.conversacion_id where v.registro_id = r) then raise exception 'PRUEBA EMB5 · 3: falla un canal y el otro sale.'; end if;
  j := public.conta_crm_presupuesto_mandar((b->>'id')::uuid, array['correo'], 'Tu presupuesto', 'Págalo: https://app.sumied.com/pagar.html?t=' || (b->>'token'), p_e);
  if j->>'no_pasa' is not null then raise exception 'PRUEBA EMB5 · 3: no pasa: %.', j; end if;
  select m.asunto || '|' || m.texto || '|' || m.origen into x from public.conta_crm_canal_mensaje m join public.conta_crm_canal_conversacion v on v.id = m.conversacion_id where v.registro_id = r;
  if x is distinct from 'Tu presupuesto|Págalo: https://app.sumied.com/pagar.html?t=' || (b->>'token') || '|persona' then raise exception 'PRUEBA EMB5 · 3: sale %.', x; end if;
  if (select paso_id || '|' || importe::numeric(10,2) from public.conta_crm_registro where id = r) <> p_e || '|121.00' then raise exception 'PRUEBA EMB5 · 3: la ficha queda %.', (select to_jsonb(g) from public.conta_crm_registro g where id = r); end if;

  perform public.conta_enlace_pago_ver(b->>'token');
  j := public.conta_crm_presupuestos(r);
  if jsonb_array_length(j) <> 1 or (j->0->>'aperturas')::int <> 1 or j->0->>'token' <> b->>'token' or j->0->>'estado' <> 'enviado' then raise exception 'PRUEBA EMB5 · 3: la ficha enseña %.', j; end if;

  -- 4 · Lo cobra el servidor (el aviso del banco), sin sesión.
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  j := public.conta_enlace_pago_ver(b->>'token');
  if j->>'estado' <> 'abierto' or j->>'tipo' <> 'presupuesto' or (j->>'total')::numeric <> 121 or j->>'concepto' <> 'Declaración de la renta' or j->>'factura' <> b->>'referencia' then raise exception 'PRUEBA EMB5 · 4: la página lee %.', j; end if;
  j := public.conta_enlace_pago_datos(b->>'token');
  if j->>'tipo' <> 'presupuesto' or (j->>'pendiente')::numeric <> 121 or j->>'presupuesto_id' <> b->>'id' or j->>'factura' <> b->>'referencia' then raise exception 'PRUEBA EMB5 · 4: los datos son %.', j; end if;
  j := public._s01_enlace_cobrar((select id from public.conta_enlace_pago where token = b->>'token'), 121, 'bizum', 'prueba-emb5', 'stripe', current_date);
  if not (j->>'hecho')::boolean then raise exception 'PRUEBA EMB5 · 4: cobrar da %.', j; end if;
  if (select paso_id from public.conta_crm_registro where id = r) <> p_g then raise exception 'PRUEBA EMB5 · 4: la ficha no pasa a Pagado. %', (select string_agg(datos::text, ' / ') from public.conta_crm_actividad where registro_id = r); end if;
  if (select estado || '|' || metodo || '|' || pagado_cent from public.conta_crm_presupuesto where id = (b->>'id')::uuid) <> 'pagado|bizum|12100' then raise exception 'PRUEBA EMB5 · 4: el presupuesto no queda pagado.'; end if;
  if not exists (select 1 from public.conta_crm_tarea where registro_id = r and titulo like 'Hacer la factura de Persona Inventada%' and responsable_id = otro) then raise exception 'PRUEBA EMB5 · 4: falta la tarea de la factura.'; end if;
  if (select count(*) from public.conta_crm_actividad where registro_id = r and tipo = 'pago') <> 1 then raise exception 'PRUEBA EMB5 · 4: falta el pago en el historial.'; end if;
  if public.conta_enlace_pago_ver(b->>'token')->>'estado' <> 'pagado' then raise exception 'PRUEBA EMB5 · 4: la página no dice que está pagado.'; end if;

  -- 5
  perform public._s01_enlace_cobrar((select id from public.conta_enlace_pago where token = b->>'token'), 121, 'bizum', 'prueba-emb5', 'stripe', current_date);
  if (select count(*) from public.conta_crm_actividad where registro_id = r and tipo = 'pago') <> 1 or (select count(*) from public.conta_crm_tarea where registro_id = r) <> 1 then raise exception 'PRUEBA EMB5 · 5: el segundo aviso repite.'; end if;

  -- 6
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  update public.conta_crm_registro set correo = 'sin.correo.emb5@example.org' where id = r2;
  b := public.conta_crm_presupuesto_preparar(r2, em, 'Alta', 5000, 'enlace');
  perform public.conta_crm_presupuesto_mandar((b->>'id')::uuid, array['correo'], 'Uno', 'https://app.sumied.com/pagar.html?t=' || (b->>'token'));
  b2 := public.conta_crm_presupuesto_preparar(r2, em, 'Alta', 4000, 'transferencia');
  if b2->>'iban' is distinct from v_iban or b2->>'token' is not null then raise exception 'PRUEBA EMB5 · 6: por transferencia da %.', b2; end if;
  perform public.conta_crm_presupuesto_mandar((b2->>'id')::uuid, array['correo'], 'Dos', 'Al IBAN ' || regexp_replace(v_iban, '(.{4})', '\1 ', 'g') || ', con la referencia ' || (b2->>'referencia'));
  if public.conta_enlace_pago_ver(b->>'token')->>'estado' <> 'anulado' then raise exception 'PRUEBA EMB5 · 6: el anterior se puede pagar.'; end if;
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  j := public._s01_enlace_cobrar((select id from public.conta_enlace_pago where token = b->>'token'), 50, 'tarjeta', 'tarde-emb5', 'stripe', current_date);
  if (select paso_id from public.conta_crm_registro where id = r2) <> p_n then raise exception 'PRUEBA EMB5 · 6: un pago de uno anulado mueve la ficha. %', j; end if;
  if not exists (select 1 from public.conta_crm_tarea where registro_id = r2 and titulo like 'Revisar el pago%') then raise exception 'PRUEBA EMB5 · 6: nadie se entera del pago tardío. %', j; end if;

  -- 7 y 8
    perform set_config('request.jwt.claims', jsonb_build_object('sub', ajeno, 'role', 'authenticated')::text, true);
    begin perform public.conta_crm_presupuesto_pagado((b2->>'id')::uuid, 'transferencia'); raise exception 'PRUEBA EMB5 · 8: otra cuenta lo marca.';
    exception when insufficient_privilege then null; end;
    begin perform public.conta_crm_presupuesto_formas(c); raise exception 'PRUEBA EMB5 · 8: otra cuenta ve las formas.';
    exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', yo, 'role', 'authenticated')::text, true);
  perform public.conta_crm_presupuesto_pagado((b2->>'id')::uuid, 'transferencia');
  if (select paso_id from public.conta_crm_registro where id = r2) <> p_g then raise exception 'PRUEBA EMB5 · 7: a mano no pasa a Pagado.'; end if;
  begin perform public.conta_crm_presupuesto_sin_efecto((b2->>'id')::uuid); raise exception 'PRUEBA EMB5 · 7: se quita uno pagado.';
  exception when others then if sqlerrm not like '%ya está pagado%' then raise; end if; end;
  b := public.conta_crm_presupuesto_preparar(r2, em, 'Otro', 4000, 'enlace');
  perform public.conta_crm_presupuesto_sin_efecto((b->>'id')::uuid);
  if public.conta_enlace_pago_ver(b->>'token')->>'estado' <> 'anulado' then raise exception 'PRUEBA EMB5 · 7: quitado y se puede pagar.'; end if;
  perform set_config('request.jwt.claims', '{"role": "service_role"}', true);
  begin perform public.conta_crm_presupuesto_mandar((b->>'id')::uuid, array['correo'], 'x', 'x'); raise exception 'PRUEBA EMB5 · 8: el servidor manda.';
  exception when insufficient_privilege then null; end;
  raise notice 'PRUEBA EMB5: bien.';
end $$;
rollback;
