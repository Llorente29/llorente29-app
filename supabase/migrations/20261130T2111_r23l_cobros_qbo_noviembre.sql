-- supabase/migrations/20261130T2111_r23l_cobros_qbo_noviembre.sql
--
-- R23l · Tanda 1 · Las respuestas de QBO del 30/11 sobre los cobros de noviembre que estaban en «Pendientes», en los casos
-- claros (comprobados contra lo leído de Cegid, conta_cegid_factura). Cambio de datos sobre lo que existe: SOLO con
-- «autorizo». No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
--   1 · El código de Cegid de dos fichas que ya existen en Sumied (mismo NIF que el cliente de Cegid) y no lo tenían: 195 y
--       726 (con «Atar al N», _conta_cegid_atar, que lo apunta en conta_cegid_atado). Sin él no se les factura.
--   2 · Lo que es cada cobro (conta_banco_decision, como los botones de «Facturar el mes»), y las facturas que paga:
--         paga una factura que ya existe: 356,95 € → 1/2742 (1259) · 211,38 € → 1/2516 (389; con los 400 € del 28/09 es
--           la factura entera de 611,38 €) · 338,80 € del 13/11 → 1/2534 (314,60 €) y 3/123 (24,20 €) (54, R23l: dos partes);
--         se factura (cliente y concepto de Cegid): 284,00 € → 1266 · 242,00 € → 1272 · 242,00 € → 536 · 121,00 € → 821 ·
--           84,70 € → 1271 · 60,00 € → 897 · 72,60 € → 726 · 53,00 € → 195 · 18,15 € → 770.
--   3 · Esos doce salen de «Pendientes» (resueltos en noviembre), para que «Facturar el mes» los mande con su línea.
-- Guarda, antes de escribir nada: cada cobro existe con su importe y sin decisión ni línea mandada; cada factura de Cegid
-- existe con su cliente y su total; cada cliente está en Cegid; cada ficha tiene el mismo NIF que su cliente de Cegid y el
-- código no lo tiene otra; cada pendiente sigue vivo. Si algo no es como se midió el 30/11, PARA sin tocar nada.
-- La relación de cobros y facturas del mes sigue cuadrando: lo cobrado no cambia; 907,13 € pasan de «pendiente» a
-- «factura que ya existe» y lo demás queda pendiente hasta que se mande.
-- Sin la empresa de QBO (staging), no hace nada. Sin nombres ni NIF (T11): ids, códigos e importes. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2111_r23l_cobros_qbo_noviembre.down.sql

do $respuestas$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (30/11, R23l)';
  v_tanda constant text := '20261130T2111_r23l_cobros_qbo_noviembre';
  r record; v_n int; v_a text; v_b text; v_fichas jsonb := '{}'::jsonb;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'R23l · 2111: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  for r in select * from (select * from (values
      ('mov:fc696dc7-319d-4393-801a-9a661468c49e', 'paga_factura', null,    1259, null, '1/2742', 35695),
      ('mov:eed59c96-83b1-44f8-94e8-27af2d752b5b', 'paga_factura', null,     389, null, '1/2516', 21138),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'paga_factura', null,      54, null, '1/2534', 33880),
      ('mov:b4db245c-f639-49a1-bf90-b5addae797ef', 'facturar',     '00001', 1266, 'Gestoría mensual octubre 2026 (cobrada en noviembre)', null, 28400),
      ('mov:fe04ab8e-3dce-4852-83c9-7a30e3cb451d', 'facturar',     '00001', 1272, 'Alta y gestoría mensual octubre 2026', null, 24200),
      ('mov:489b6504-c321-4dc2-9519-99f5dca5eca9', 'facturar',     '0039',   536, 'Atención del requerimiento de Hacienda', null, 24200),
      ('mov:df086ac2-5153-4a8d-9101-20ef7ad2c581', 'facturar',     '0039',   821, 'Estados financieros (EEFF) para extranjería', null, 12100),
      ('mov:5c44f47a-641f-41b1-901b-01652e688245', 'facturar',     '00001', 1271, 'Gestoría mensual octubre 2026', null, 8470),
      ('mov:8bb21f5e-bf7a-4c17-a431-1f1047376695', 'facturar',     '0035',   897, 'Cita online de asesoría', null, 6000),
      ('mov:524c9f76-5b3b-4829-930a-f52392154d50', 'facturar',     '0039',   726, 'Trámite de certificado electrónico', null, 7260),
      ('mov:a3134aa9-1683-4366-97ff-1acf6e82e4c9', 'facturar',     '00001',  195, 'Contabilidad octubre 2026', null, 5300),
      ('mov:e1fde866-2d9f-401e-bff1-76ea1279e6c6', 'facturar',     '0039',   770, 'Trámite de baja de autónomo', null, 1815)) x(clave, decision, concepto, cliente, texto, factura, cent)) d loop
    if not exists (select 1 from public.conta_banco_cobro b where b.company_id = v_e and 'mov:' || b.movement_id = r.clave and round(b.importe * 100) = r.cent and b.mes = date '2026-11-01') then
      raise exception 'R23l · 2111: el cobro % de % céntimos no está en noviembre como se midió el 30/11: PARA.', r.clave, r.cent;
    end if;
    if exists (select 1 from public.conta_banco_decision where company_id = v_e and clave = r.clave) then
      raise exception 'R23l · 2111: el cobro % ya tiene una decisión: no se pisa. PARA.', r.clave;
    end if;
    if exists (select 1 from public.conta_cegid_incidencia where company_id = v_e and (origen_clave = r.clave or gc_cobro_id like r.clave || '%') and estado in ('mandando', 'mandada', 'facturada')) then
      raise exception 'R23l · 2111: el cobro % ya tiene una línea mandada: PARA.', r.clave;
    end if;
    if not exists (select 1 from public.conta_cegid_cliente where company_id = v_e and codigo = r.cliente) then
      raise exception 'R23l · 2111: el cliente % no está en lo leído de Cegid: PARA.', r.cliente;
    end if;
    if not exists (select 1 from public.conta_factura_pendiente where company_id = v_e and clave = r.clave and deshecho_at is null and resuelto_at is null) then
      raise exception 'R23l · 2111: el cobro % ya no está en Pendientes: PARA.', r.clave;
    end if;
  end loop;
  for r in select * from (select * from (values
      ('mov:fc696dc7-319d-4393-801a-9a661468c49e', '1/2742', 1259, 35695, null::bigint),
      ('mov:eed59c96-83b1-44f8-94e8-27af2d752b5b', '1/2516',  389, 61138, null),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', '1/2534',   54, 31460, 31460),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', '3/123',    54,  2420,  2420)) x(clave, factura, cliente, total_cent, parte_cent)) f loop
    if not exists (select 1 from public.conta_cegid_factura f where f.company_id = v_e and f.ejercicio = 2026 and f.serie || '/' || f.codigo = r.factura
                    and f.cliente = r.cliente and round(f.total * 100) = r.total_cent) then
      raise exception 'R23l · 2111: la factura % de Cegid no es del cliente % por % céntimos: PARA.', r.factura, r.cliente, r.total_cent;
    end if;
  end loop;
  select sum(f.parte_cent) into v_n from (select * from (values
      ('mov:fc696dc7-319d-4393-801a-9a661468c49e', '1/2742', 1259, 35695, null::bigint),
      ('mov:eed59c96-83b1-44f8-94e8-27af2d752b5b', '1/2516',  389, 61138, null),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', '1/2534',   54, 31460, 31460),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', '3/123',    54,  2420,  2420)) x(clave, factura, cliente, total_cent, parte_cent)) f where f.clave = 'mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931';
  if v_n <> 33880 then raise exception 'R23l · 2111: las dos partes no suman el cobro: PARA.'; end if;
  for r in select * from (select * from (values ('88b0db26-418d-4efe-8af4-4ee27af75276'::uuid, 195), ('b5961a44-6230-418a-9ef4-68c260cfcdb6'::uuid, 726)) x(party, codigo)) a loop
    if not exists (select 1 from public.party where id = r.party and account_id = v_acc and archived_at is null) then
      raise exception 'R23l · 2111: la ficha del código % no es de la cuenta de QBO o está archivada: PARA.', r.codigo;
    end if;
    select upper(regexp_replace(coalesce(nif, ''), '[^0-9A-Za-z]', '', 'g')) into v_a from public.conta_cegid_cliente where company_id = v_e and codigo = r.codigo;
    select upper(regexp_replace(coalesce(tax_id, ''), '[^0-9A-Za-z]', '', 'g')) into v_b from public.party where id = r.party;
    if coalesce(v_a, '') = '' or v_a is distinct from v_b then
      raise exception 'R23l · 2111: la ficha y el cliente % de Cegid no tienen el mismo NIF: PARA.', r.codigo;
    end if;
    if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = r.codigo) then
      raise exception 'R23l · 2111: el código % ya lo tiene una ficha en Sumied: PARA.', r.codigo;
    end if;
    if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.party and codigo_cliente is not null) then
      raise exception 'R23l · 2111: la ficha del código % ya tiene otro código: PARA.', r.codigo;
    end if;
  end loop;

  -- 1 · Los dos códigos de Cegid. La fila de antes de cada ficha (o ninguna), entera, para la vuelta atrás exacta: va en
  -- conta_banco_decision.antes de la decisión de su cliente.
  for r in select * from (select * from (values ('88b0db26-418d-4efe-8af4-4ee27af75276'::uuid, 195), ('b5961a44-6230-418a-9ef4-68c260cfcdb6'::uuid, 726)) x(party, codigo)) a loop
    v_fichas := v_fichas || jsonb_build_object(r.codigo::text, (select to_jsonb(c) from public.conta_cobro_cliente c where c.company_id = v_e and c.party_id = r.party));
    perform public._conta_cegid_atar(v_e, r.party, r.codigo, 'a_mano', v_quien);
  end loop;
  -- Cada cliente al que se factura tiene ya su ficha con su código.
  for r in select * from (select * from (values
      ('mov:fc696dc7-319d-4393-801a-9a661468c49e', 'paga_factura', null,    1259, null, '1/2742', 35695),
      ('mov:eed59c96-83b1-44f8-94e8-27af2d752b5b', 'paga_factura', null,     389, null, '1/2516', 21138),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'paga_factura', null,      54, null, '1/2534', 33880),
      ('mov:b4db245c-f639-49a1-bf90-b5addae797ef', 'facturar',     '00001', 1266, 'Gestoría mensual octubre 2026 (cobrada en noviembre)', null, 28400),
      ('mov:fe04ab8e-3dce-4852-83c9-7a30e3cb451d', 'facturar',     '00001', 1272, 'Alta y gestoría mensual octubre 2026', null, 24200),
      ('mov:489b6504-c321-4dc2-9519-99f5dca5eca9', 'facturar',     '0039',   536, 'Atención del requerimiento de Hacienda', null, 24200),
      ('mov:df086ac2-5153-4a8d-9101-20ef7ad2c581', 'facturar',     '0039',   821, 'Estados financieros (EEFF) para extranjería', null, 12100),
      ('mov:5c44f47a-641f-41b1-901b-01652e688245', 'facturar',     '00001', 1271, 'Gestoría mensual octubre 2026', null, 8470),
      ('mov:8bb21f5e-bf7a-4c17-a431-1f1047376695', 'facturar',     '0035',   897, 'Cita online de asesoría', null, 6000),
      ('mov:524c9f76-5b3b-4829-930a-f52392154d50', 'facturar',     '0039',   726, 'Trámite de certificado electrónico', null, 7260),
      ('mov:a3134aa9-1683-4366-97ff-1acf6e82e4c9', 'facturar',     '00001',  195, 'Contabilidad octubre 2026', null, 5300),
      ('mov:e1fde866-2d9f-401e-bff1-76ea1279e6c6', 'facturar',     '0039',   770, 'Trámite de baja de autónomo', null, 1815)) x(clave, decision, concepto, cliente, texto, factura, cent)) d where d.decision = 'facturar' loop
    if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = r.cliente) then
      raise exception 'R23l · 2111: el cliente % no tiene ficha en Sumied con su código: no se le factura. PARA.', r.cliente;
    end if;
  end loop;

  -- 2 · Las decisiones y las partes.
  insert into public.conta_banco_decision (company_id, account_id, clave, decision, concepto, cliente, texto, factura, quien, antes)
  select v_e, v_acc, d.clave, d.decision, d.concepto, d.cliente, d.texto, d.factura, v_quien,
         jsonb_build_object('tanda', v_tanda) || case when v_fichas ? d.cliente::text
           then jsonb_build_object('ficha_party', (select a.party::text from (select * from (values ('88b0db26-418d-4efe-8af4-4ee27af75276'::uuid, 195), ('b5961a44-6230-418a-9ef4-68c260cfcdb6'::uuid, 726)) x(party, codigo)) a where a.codigo = d.cliente), 'ficha_antes', v_fichas->(d.cliente::text)) else '{}'::jsonb end
    from (select * from (values
      ('mov:fc696dc7-319d-4393-801a-9a661468c49e', 'paga_factura', null,    1259, null, '1/2742', 35695),
      ('mov:eed59c96-83b1-44f8-94e8-27af2d752b5b', 'paga_factura', null,     389, null, '1/2516', 21138),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'paga_factura', null,      54, null, '1/2534', 33880),
      ('mov:b4db245c-f639-49a1-bf90-b5addae797ef', 'facturar',     '00001', 1266, 'Gestoría mensual octubre 2026 (cobrada en noviembre)', null, 28400),
      ('mov:fe04ab8e-3dce-4852-83c9-7a30e3cb451d', 'facturar',     '00001', 1272, 'Alta y gestoría mensual octubre 2026', null, 24200),
      ('mov:489b6504-c321-4dc2-9519-99f5dca5eca9', 'facturar',     '0039',   536, 'Atención del requerimiento de Hacienda', null, 24200),
      ('mov:df086ac2-5153-4a8d-9101-20ef7ad2c581', 'facturar',     '0039',   821, 'Estados financieros (EEFF) para extranjería', null, 12100),
      ('mov:5c44f47a-641f-41b1-901b-01652e688245', 'facturar',     '00001', 1271, 'Gestoría mensual octubre 2026', null, 8470),
      ('mov:8bb21f5e-bf7a-4c17-a431-1f1047376695', 'facturar',     '0035',   897, 'Cita online de asesoría', null, 6000),
      ('mov:524c9f76-5b3b-4829-930a-f52392154d50', 'facturar',     '0039',   726, 'Trámite de certificado electrónico', null, 7260),
      ('mov:a3134aa9-1683-4366-97ff-1acf6e82e4c9', 'facturar',     '00001',  195, 'Contabilidad octubre 2026', null, 5300),
      ('mov:e1fde866-2d9f-401e-bff1-76ea1279e6c6', 'facturar',     '0039',   770, 'Trámite de baja de autónomo', null, 1815)) x(clave, decision, concepto, cliente, texto, factura, cent)) d;
  insert into public.conta_banco_decision_parte (company_id, clave, factura, cent, account_id, quien)
  select v_e, f.clave, f.factura, f.parte_cent, v_acc, v_quien from (select * from (values
      ('mov:fc696dc7-319d-4393-801a-9a661468c49e', '1/2742', 1259, 35695, null::bigint),
      ('mov:eed59c96-83b1-44f8-94e8-27af2d752b5b', '1/2516',  389, 61138, null),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', '1/2534',   54, 31460, 31460),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', '3/123',    54,  2420,  2420)) x(clave, factura, cliente, total_cent, parte_cent)) f where f.parte_cent is not null;

  -- 3 · Fuera de Pendientes: se facturan (o pagan) en noviembre.
  update public.conta_factura_pendiente p set resuelto_por = v_quien, resuelto_por_id = null, resuelto_at = now(), resuelto_mes = date '2026-11-01'
   where p.company_id = v_e and p.clave in (select d.clave from (select * from (values
      ('mov:fc696dc7-319d-4393-801a-9a661468c49e', 'paga_factura', null,    1259, null, '1/2742', 35695),
      ('mov:eed59c96-83b1-44f8-94e8-27af2d752b5b', 'paga_factura', null,     389, null, '1/2516', 21138),
      ('mov:d026732c-0bdf-49ed-a3ab-9b8ccef46931', 'paga_factura', null,      54, null, '1/2534', 33880),
      ('mov:b4db245c-f639-49a1-bf90-b5addae797ef', 'facturar',     '00001', 1266, 'Gestoría mensual octubre 2026 (cobrada en noviembre)', null, 28400),
      ('mov:fe04ab8e-3dce-4852-83c9-7a30e3cb451d', 'facturar',     '00001', 1272, 'Alta y gestoría mensual octubre 2026', null, 24200),
      ('mov:489b6504-c321-4dc2-9519-99f5dca5eca9', 'facturar',     '0039',   536, 'Atención del requerimiento de Hacienda', null, 24200),
      ('mov:df086ac2-5153-4a8d-9101-20ef7ad2c581', 'facturar',     '0039',   821, 'Estados financieros (EEFF) para extranjería', null, 12100),
      ('mov:5c44f47a-641f-41b1-901b-01652e688245', 'facturar',     '00001', 1271, 'Gestoría mensual octubre 2026', null, 8470),
      ('mov:8bb21f5e-bf7a-4c17-a431-1f1047376695', 'facturar',     '0035',   897, 'Cita online de asesoría', null, 6000),
      ('mov:524c9f76-5b3b-4829-930a-f52392154d50', 'facturar',     '0039',   726, 'Trámite de certificado electrónico', null, 7260),
      ('mov:a3134aa9-1683-4366-97ff-1acf6e82e4c9', 'facturar',     '00001',  195, 'Contabilidad octubre 2026', null, 5300),
      ('mov:e1fde866-2d9f-401e-bff1-76ea1279e6c6', 'facturar',     '0039',   770, 'Trámite de baja de autónomo', null, 1815)) x(clave, decision, concepto, cliente, texto, factura, cent)) d) and p.deshecho_at is null and p.resuelto_at is null;
  get diagnostics v_n = row_count;
  if v_n <> 12 then raise exception 'R23l · 2111: salen de Pendientes % de 12: PARA.', v_n; end if;

  select count(*) into v_n from public.conta_banco_decision where company_id = v_e and quien = v_quien;
  if v_n <> 12 then raise exception 'R23l · 2111: al acabar hay % de las 12 decisiones: PARA.', v_n; end if;
  raise notice 'R23l · 2111: 2 códigos de Cegid, 12 decisiones (3 pagan facturas que ya existen, 9 se facturan) y 12 fuera de Pendientes.';
end $respuestas$;
