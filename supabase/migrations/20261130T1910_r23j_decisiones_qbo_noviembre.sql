-- supabase/migrations/20261130T1910_r23j_decisiones_qbo_noviembre.sql
--
-- R23j · Las decisiones de QBO del 30/11 sobre las facturas de noviembre (decisiones_7_facturas.md), en lo que es solo de
-- Sumied. Cambio de datos sobre lo que existe: SOLO con «autorizo». No habla con Cegid ni con GoCardless.
--
--   1 · El código de Cegid en Sumied de cinco fichas que se facturan y no lo tenían (sin él no se emite: conta_qbo_emitir
--       pide la ficha con su código): 749, 800, 821, 826 y 508. Con la función de «Atar al N» (_conta_cegid_atar, Q10),
--       que lo apunta en conta_cegid_atado. Guarda: la ficha es de la cuenta, tiene el MISMO NIF que el cliente de Cegid
--       (se compara aquí, no se escribe), ningún otro tiene ese código y ella no tiene otro.
--   2 · El cliente de GoCardless que paga, a la ficha que se factura (como «Es esta», conta_gc_enlace_confirmar, y como la
--       tanda Q08 1207): la decisión (la que lee la lectura de cada noche, para que no lo vuelva a casar por el correo),
--       el enlace por una persona, los dos enlaces de antes y sus mandatos de Sumied:
--         CU01KK31D04CM3                 439  → 749
--         CU01KJX7F3K6Z3                 750  → 780
--         CU01KVQ6HBY1T8                 905  → 800
--         CU01M47QWWDSM1JK2S0BM7MQRJWC   614  → 821
--         CU004F1PF0VZ50                 1265 → 508
--       La ficha de antes se queda con el cliente de GoCardless que le pondría la lectura de la noche (otro casado con
--       ella, por el mismo orden: el de una persona, más mandatos vivos, más suscripciones, el id más bajo) o sin ninguno.
--       Guarda: cada cliente de GoCardless está, la ficha de antes lo tiene con su código y nadie lo ha decidido a mano.
-- Lo de antes, entero, en conta_gc_enlace.antes (con «tanda»): la vuelta atrás lo deja exactamente igual.
--
-- NO cambia el cliente de las líneas mandadas de noviembre (conta_cegid_incidencia.cliente): siguen en Cegid (sin retirar)
-- y «Retirar de Cegid» las borra allí por su cliente y su número; con otro cliente borraría la de otro o dejaría la de
-- verdad en Cegid. Eso se hace por Cegid (deshacer del cliente de antes y mandar al de ahora), no en una tanda.
-- No toca líneas, cobros, recibos, correcciones ni facturas: la relación de cobros y facturas del mes no cambia.
-- Sin la empresa de QBO (staging), no hace nada. Sin nombres ni NIF (T11): ids y códigos. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T1910_r23j_decisiones_qbo_noviembre.down.sql

do $decisiones$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (30/11)';
  v_tanda constant text := '20261130T1910_r23j_decisiones_qbo_noviembre';
  r record; v_n int; v_nif_cegid text; v_nif_ficha text; v_cod int; v_antes jsonb; v_otro_gc text; v_otro_por text; v_gc text; v_nombre text; v_frase text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'R23j · 1910: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  for r in select * from (values
      ('67551484-bac4-4c61-8daa-a40b075cadd2'::uuid, 749), ('3a603a26-8a7e-4996-81c6-295ad2079012'::uuid, 800),
      ('74602ca5-4e01-4013-b736-b4ca0a6ce012'::uuid, 821), ('a9f70f1c-e22a-408c-90b0-c2e3cac78563'::uuid, 826),
      ('f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9'::uuid, 508)) x(party, codigo) loop
    if not exists (select 1 from public.party where id = r.party and account_id = v_acc) then
      raise exception 'R23j · 1910: la ficha del código % no es de la cuenta de QBO: PARA.', r.codigo;
    end if;
    select upper(regexp_replace(coalesce(nif, ''), '[^0-9A-Za-z]', '', 'g')) into v_nif_cegid from public.conta_cegid_cliente where company_id = v_e and codigo = r.codigo;
    select upper(regexp_replace(coalesce(tax_id, ''), '[^0-9A-Za-z]', '', 'g')) into v_nif_ficha from public.party where id = r.party;
    if coalesce(v_nif_cegid, '') = '' or v_nif_cegid is distinct from v_nif_ficha then
      raise exception 'R23j · 1910: la ficha y el cliente % de Cegid no tienen el mismo NIF: PARA.', r.codigo;
    end if;
    if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = r.codigo) then
      raise exception 'R23j · 1910: el código % ya lo tiene una ficha en Sumied: PARA.', r.codigo;
    end if;
    if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.party and codigo_cliente is not null) then
      raise exception 'R23j · 1910: la ficha del código % ya tiene otro código: PARA.', r.codigo;
    end if;
  end loop;
  for r in select * from (values
      ('CU01KK31D04CM3',               'b9fdeedc-2f59-4ae6-b645-d4d02fb5dd79'::uuid,  439, '67551484-bac4-4c61-8daa-a40b075cadd2'::uuid, 749),
      ('CU01KJX7F3K6Z3',               '1e19ccb2-549b-40b2-9660-77f1eb9973ea'::uuid,  750, 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc'::uuid, 780),
      ('CU01KVQ6HBY1T8',               '66b5622b-21b1-42f4-bcec-6576dc061253'::uuid,  905, '3a603a26-8a7e-4996-81c6-295ad2079012'::uuid, 800),
      ('CU01M47QWWDSM1JK2S0BM7MQRJWC', 'b9bd9b9c-2682-4486-84f0-de1561f0a512'::uuid,  614, '74602ca5-4e01-4013-b736-b4ca0a6ce012'::uuid, 821),
      ('CU004F1PF0VZ50',               '814ff88d-5a6c-41e0-b8ef-0a98a20694c8'::uuid, 1265, 'f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9'::uuid, 508)) x(gc, vieja, cod_vieja, nueva, cod_nueva) loop
    if not exists (select 1 from public.conta_gc_cliente where company_id = v_e and gc_id = r.gc) then
      raise exception 'R23j · 1910: el cliente % de GoCardless no está en lo leído: PARA.', r.gc;
    end if;
    if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.vieja and codigo_cliente = r.cod_vieja and gc_cliente_id = r.gc) then
      raise exception 'R23j · 1910: el cliente % de GoCardless ya no está en la ficha % como se midió el 30/11: PARA.', r.gc, r.cod_vieja;
    end if;
    if not exists (select 1 from public.party where id = r.nueva and account_id = v_acc) then
      raise exception 'R23j · 1910: la ficha % no es de la cuenta de QBO: PARA.', r.cod_nueva;
    end if;
    if exists (select 1 from public.conta_gestoria_decision where company_id = v_e and gc_cliente_id = r.gc and tipo = 'enlace')
       or exists (select 1 from public.conta_gc_enlace where company_id = v_e and gc_cliente_id = r.gc and por = 'persona') then
      raise exception 'R23j · 1910: el cliente % de GoCardless ya lo ha decidido una persona: no se pisa. PARA.', r.gc;
    end if;
  end loop;

  -- 1 · Los códigos de Cegid.
  for r in select * from (values
      ('67551484-bac4-4c61-8daa-a40b075cadd2'::uuid, 749), ('3a603a26-8a7e-4996-81c6-295ad2079012'::uuid, 800),
      ('74602ca5-4e01-4013-b736-b4ca0a6ce012'::uuid, 821), ('a9f70f1c-e22a-408c-90b0-c2e3cac78563'::uuid, 826),
      ('f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9'::uuid, 508)) x(party, codigo) loop
    perform public._conta_cegid_atar(v_e, r.party, r.codigo, 'a_mano', v_quien);
  end loop;

  -- 2 · Los casados.
  for r in select * from (values
      ('CU01KK31D04CM3',               'b9fdeedc-2f59-4ae6-b645-d4d02fb5dd79'::uuid,  439, '67551484-bac4-4c61-8daa-a40b075cadd2'::uuid, 749),
      ('CU01KJX7F3K6Z3',               '1e19ccb2-549b-40b2-9660-77f1eb9973ea'::uuid,  750, 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc'::uuid, 780),
      ('CU01KVQ6HBY1T8',               '66b5622b-21b1-42f4-bcec-6576dc061253'::uuid,  905, '3a603a26-8a7e-4996-81c6-295ad2079012'::uuid, 800),
      ('CU01M47QWWDSM1JK2S0BM7MQRJWC', 'b9bd9b9c-2682-4486-84f0-de1561f0a512'::uuid,  614, '74602ca5-4e01-4013-b736-b4ca0a6ce012'::uuid, 821),
      ('CU004F1PF0VZ50',               '814ff88d-5a6c-41e0-b8ef-0a98a20694c8'::uuid, 1265, 'f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9'::uuid, 508)) x(gc, vieja, cod_vieja, nueva, cod_nueva) loop
    select coalesce(nombre, gc_id) into v_gc from public.conta_gc_cliente where company_id = v_e and gc_id = r.gc;
    select name into v_nombre from public.party where id = r.nueva;
    v_frase := format('Enlazado: %s de GoCardless es %s. Desde ahora sus cobros salen en su ficha.', v_gc, v_nombre);
    -- El otro cliente de GoCardless que la lectura de la noche le pondría a la ficha de antes (o ninguno).
    v_otro_gc := null; v_otro_por := null;
    select g.gc_id, g.casado_por into v_otro_gc, v_otro_por from public.conta_gc_cliente g
     where g.company_id = v_e and g.party_id = r.vieja and g.gc_id <> r.gc
     order by (g.casado_por = 'persona') desc, g.mandatos_vivos desc nulls last, g.suscripciones_activas desc nulls last, g.gc_id limit 1;

    -- Lo de antes, entero, para la vuelta atrás exacta.
    v_antes := jsonb_build_object(
      'tanda', v_tanda,
      'enlace', (select to_jsonb(e) from public.conta_gc_enlace e where e.company_id = v_e and e.gc_cliente_id = r.gc),
      'gc_cliente', (select jsonb_build_object('party_id', g.party_id, 'casado_por', g.casado_por) from public.conta_gc_cliente g where g.company_id = v_e and g.gc_id = r.gc),
      'cobro_cliente_nueva', (select to_jsonb(c) from public.conta_cobro_cliente c where c.company_id = v_e and c.party_id = r.nueva),
      'cobro_cliente_vieja', (select to_jsonb(c) from public.conta_cobro_cliente c where c.company_id = v_e and c.party_id = r.vieja),
      'mandatos', coalesce((select jsonb_agg(jsonb_build_object('id', cm.id, 'party_id', cm.party_id))
                              from public.conta_mandato cm join public.conta_gc_mandato gm on gm.company_id = cm.company_id and gm.gc_id = cm.gc_mandato_id
                             where cm.company_id = v_e and gm.gc_cliente_id = r.gc), '[]'::jsonb));

    -- La decisión: la lee la lectura de cada noche y ya no lo vuelve a casar por el correo.
    insert into public.conta_gestoria_decision (account_id, company_id, tipo, party_id, gc_cliente_id, porque, frase, quien, quien_name)
    values (v_acc, v_e, 'enlace', r.nueva, r.gc, 'Decisión de QBO del 30/11 (a quién se factura), confirmada por Julio.', v_frase, null, v_quien);

    -- El enlace, por una persona, con lo de antes.
    insert into public.conta_gc_enlace (company_id, gc_cliente_id, account_id, party_id, por, estado, candidatas, porque, quien, quien_name, decidido_at, updated_at, antes)
    values (v_e, r.gc, v_acc, r.nueva, 'persona', 'atado', '{}', format('%s: es «%s».', v_quien, v_nombre), null, v_quien, now(), now(), v_antes)
    on conflict (company_id, gc_cliente_id) do update set
      party_id = excluded.party_id, por = 'persona', estado = 'atado', candidatas = '{}', porque = excluded.porque,
      quien = null, quien_name = excluded.quien_name, decidido_at = excluded.decidido_at, updated_at = excluded.updated_at, antes = excluded.antes;

    -- Los dos enlaces de antes: el cliente de GoCardless y la ficha que se factura.
    update public.conta_gc_cliente set party_id = r.nueva, casado_por = 'persona' where company_id = v_e and gc_id = r.gc;
    insert into public.conta_cobro_cliente (company_id, party_id, account_id, forma_cobro, gc_cliente_id, gc_casado_por, updated_by_name)
    values (v_e, r.nueva, v_acc, 'gocardless', r.gc, 'persona', v_quien)
    on conflict (company_id, party_id) do update set gc_cliente_id = excluded.gc_cliente_id, gc_casado_por = 'persona',
      forma_cobro = coalesce(public.conta_cobro_cliente.forma_cobro, 'gocardless'), updated_at = now(), updated_by_name = excluded.updated_by_name;
    -- La ficha de antes ya no es la de este cliente de GoCardless.
    update public.conta_cobro_cliente set gc_cliente_id = v_otro_gc, gc_casado_por = v_otro_por, updated_at = now(), updated_by_name = v_quien
     where company_id = v_e and party_id = r.vieja and gc_cliente_id = r.gc;

    -- Sus mandatos de Sumied, a la ficha que se factura.
    update public.conta_mandato cm set party_id = r.nueva
      from public.conta_gc_mandato gm
     where gm.company_id = v_e and gm.gc_cliente_id = r.gc and cm.company_id = v_e and cm.gc_mandato_id = gm.gc_id and cm.party_id is distinct from r.nueva;

    raise notice 'R23j · 1910: % (de la ficha % a la %)', r.gc, r.cod_vieja, r.cod_nueva;
  end loop;

  select count(*) into v_n from public.conta_cobro_cliente c join (values
      ('CU01KK31D04CM3',               'b9fdeedc-2f59-4ae6-b645-d4d02fb5dd79'::uuid,  439, '67551484-bac4-4c61-8daa-a40b075cadd2'::uuid, 749),
      ('CU01KJX7F3K6Z3',               '1e19ccb2-549b-40b2-9660-77f1eb9973ea'::uuid,  750, 'af64d64b-5380-4af6-91b4-a3bab0b6fcdc'::uuid, 780),
      ('CU01KVQ6HBY1T8',               '66b5622b-21b1-42f4-bcec-6576dc061253'::uuid,  905, '3a603a26-8a7e-4996-81c6-295ad2079012'::uuid, 800),
      ('CU01M47QWWDSM1JK2S0BM7MQRJWC', 'b9bd9b9c-2682-4486-84f0-de1561f0a512'::uuid,  614, '74602ca5-4e01-4013-b736-b4ca0a6ce012'::uuid, 821),
      ('CU004F1PF0VZ50',               '814ff88d-5a6c-41e0-b8ef-0a98a20694c8'::uuid, 1265, 'f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9'::uuid, 508)) x(gc, vieja, cod_vieja, nueva, cod_nueva) on x.nueva = c.party_id and x.gc = c.gc_cliente_id and x.cod_nueva = c.codigo_cliente
   where c.company_id = v_e;
  if v_n <> 5 then raise exception 'R23j · 1910: al acabar, % de las 5 fichas tienen su código y su cliente de GoCardless: PARA.', v_n; end if;
  select count(*) into v_n from public.conta_cobro_cliente c join (values
      ('67551484-bac4-4c61-8daa-a40b075cadd2'::uuid, 749), ('3a603a26-8a7e-4996-81c6-295ad2079012'::uuid, 800),
      ('74602ca5-4e01-4013-b736-b4ca0a6ce012'::uuid, 821), ('a9f70f1c-e22a-408c-90b0-c2e3cac78563'::uuid, 826),
      ('f7c21078-5bfe-48f9-bb9c-647b7d9c4fc9'::uuid, 508)) x(party, codigo) on x.party = c.party_id and x.codigo = c.codigo_cliente where c.company_id = v_e;
  if v_n <> 5 then raise exception 'R23j · 1910: al acabar, % de los 5 códigos están en su ficha: PARA.', v_n; end if;
end $decisiones$;
