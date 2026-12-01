-- supabase/migrations/20261130T2210_r23m_juntar_parejas_qbo.sql
--
-- R23m · Las parejas de fichas de QBO Integrity que impedían escribir su NIF en «Datos de los clientes» (30/11: «el NIF ya
-- lo tiene otra ficha de Sumied: hay que juntarlas antes»), juntadas con «Juntar con…» (_conta_cliente_juntar, la 2200).
-- Cambio de datos sobre lo que existe: SOLO con «autorizo». No habla con Cegid, Bitrix24 ni GoCardless.
--
-- En cada pareja QUEDA la ficha que trajo la migración de ERP10 (tiene la contabilidad: facturas, apuntes y su 430; ERP10 es
-- la verdad, decisión del 30/11) y SE VA la de la gestoría (la del código de Cegid), que queda archivada. Pasa a la que queda
-- todo lo de la gestoría y el cobro: el código de cliente (y con él las facturas de noviembre, que van por código), GoCardless,
-- el recibo preparado de noviembre, las líneas, los datos fiscales dato a dato, los apuntes… (la lista, en la 2200).
-- El NIF: la que queda ya tiene el que Cegid da a su código (lo comprueba la guarda), así que no se escribe ninguno.
--
-- La guarda, ANTES de tocar nada, para cada pareja: las dos son de la cuenta de QBO y no están archivadas; la que se va tiene
-- ESE código de cliente en QBO Integrity y ninguna contabilidad; la que queda tiene contabilidad y ningún código; el NIF de la
-- que queda es el que Cegid da a ese código; y los nombres son de la misma persona o sociedad (dos palabras o más en común,
-- también con el nombre de Cegid). Si una falla, PARA sin tocar nada.
-- Y dos más (Julio, 30/11 13:20): las fichas de Sumied sin código de dos clientes que pasaron de NIE a DNI son los 363 y 807
-- de Cegid. Se juntan con su ficha de ERP10 (la del NIE, con la contabilidad: queda ella) y queda el DNI (la regla de la 2200);
-- después se les ata el código (_conta_cegid_atar, como «Atar al N») y se pone la dirección de Cegid en sus datos fiscales,
-- cada dato apuntado en conta_cliente_dato_cambio. Lo de antes, en la propia junta (conta_cliente_union.antes->'_tanda').
-- Fuera de la tanda (no son claramente la misma, o las dos tienen contabilidad): 220, 502 y 1013 (se dice en el PR).
-- Sin la empresa de QBO (staging), no hace nada. Solo ids y códigos (T11). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261130T2210_r23m_juntar_parejas_qbo.down.sql

do $juntar$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'QBO vía Julio (30/11)';
  v_tanda constant text := '20261130T2210_r23m_juntar_parejas_qbo';
  r record; v_q public.party; v_s public.party; v_nif text; v_cegid text; v_res jsonb; v_n int; g public.conta_cegid_cliente; v_union uuid; v_guarda jsonb;
  v_atado uuid; v_campo text; v_valor text; v_antes text; v_dni text;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'R23m · 2210: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  for r in select * from (values
      ( 85, '1c7ab2fa-269b-44bf-8d15-054b7ff9f359'::uuid, '96025548-97bb-40bc-90d9-b36e42a34875'::uuid),
      (470, '3f1d2c1e-ce96-4140-9a82-58ed0e93089e'::uuid, 'a9403c35-26d9-48e7-b693-bec52a223231'::uuid),
      (630, '606931bc-9bbf-412f-85d9-9dd2bc425952'::uuid, '1cdcdf48-ee29-439c-bf26-141dc7b704ea'::uuid),
      (697, 'd6355b16-7409-425c-8df9-b745d3da80ea'::uuid, '982629d9-7adf-43b1-a9af-3aacf2d1b1f6'::uuid),
      (701, '34ea56b3-f258-44dc-a478-b026ab6d14e9'::uuid, '06af3c1f-5a21-4ad4-bec7-cf69de4e3d46'::uuid),
      (724, '5e59cdba-1d7b-4a48-ae90-9eabf48f929e'::uuid, 'dffb7f63-f8e4-49e7-96b9-43e8cd121a33'::uuid),
      (742, '4c2d0d99-5705-4477-ad61-8aaacbceaf6a'::uuid, '2ddab084-df2d-469e-9725-c3c507175c86'::uuid),
      (271, '46707570-7e9b-4110-8740-49f9affdd686'::uuid, '941915a8-1ba4-4fdb-841b-580aa7fbd881'::uuid)) x(codigo, queda, se_va) loop
    select * into v_q from public.party where id = r.queda and account_id = v_acc;
    select * into v_s from public.party where id = r.se_va and account_id = v_acc;
    if v_q.id is null or v_s.id is null then raise exception 'R23m · 2210: las fichas del % no son de la cuenta de QBO: PARA.', r.codigo; end if;
    if v_q.archived_at is not null or v_s.archived_at is not null then raise exception 'R23m · 2210: una ficha del % está archivada: PARA.', r.codigo; end if;
    if not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.se_va and codigo_cliente = r.codigo) then
      raise exception 'R23m · 2210: la ficha de la gestoría ya no tiene el código %: PARA.', r.codigo;
    end if;
    if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = r.queda and codigo_cliente is not null) then
      raise exception 'R23m · 2210: la ficha de ERP10 del % ya tiene un código: PARA.', r.codigo;
    end if;
    if public._conta_cliente_contabilidad(r.queda) = 0 or public._conta_cliente_contabilidad(r.se_va) > 0 then
      raise exception 'R23m · 2210: en el % la contabilidad no está donde se midió el 30/11: PARA.', r.codigo;
    end if;
    select public.party_nif(nif), nombre_fiscal into v_nif, v_cegid from public.conta_cegid_cliente where company_id = v_e and codigo = r.codigo;
    if v_nif is null or v_nif is distinct from public.party_nif(v_q.tax_id) then
      raise exception 'R23m · 2210: la ficha de ERP10 del % no tiene el NIF que Cegid da a ese código: PARA.', r.codigo;
    end if;
    if cardinality(array(select unnest(public._conta_nombre_palabras(v_q.name)) intersect select unnest(public._conta_nombre_palabras(v_s.name)))) < 2
       or cardinality(array(select unnest(public._conta_nombre_palabras(v_q.name)) intersect select unnest(public._conta_nombre_palabras(v_cegid)))) < 2 then
      raise exception 'R23m · 2210: los nombres del % no son claramente de la misma persona o sociedad: PARA.', r.codigo;
    end if;
    if exists (select 1 from public.conta_cliente_union where deshecho_at is null and (kept_party_id in (r.queda, r.se_va) or gone_party_id in (r.queda, r.se_va))) then
      raise exception 'R23m · 2210: las fichas del % ya se juntaron: PARA.', r.codigo;
    end if;
  end loop;

  -- Los dos que pasaron de NIE a DNI: la ficha de ERP10 (con el NIE de Cegid y la contabilidad) y la de Sumied (con un DNI,
  -- sin código ni contabilidad); el código, de nadie.
  for r in select * from (values
      (363, '19e831af-83db-47fc-8d96-42ce6f0d2af2'::uuid, '818026b9-f469-4381-bf15-971fdae88a9f'::uuid),
      (807, 'b6f007b8-6b89-4652-9f97-e1df0a8547e1'::uuid, '08085c97-9f3b-42cb-a7b2-84877808c946'::uuid)) x(codigo, queda, se_va) loop
    select * into v_q from public.party where id = r.queda and account_id = v_acc;
    select * into v_s from public.party where id = r.se_va and account_id = v_acc;
    select * into g from public.conta_cegid_cliente where company_id = v_e and codigo = r.codigo;
    if v_q.id is null or v_s.id is null or g.codigo is null then raise exception 'R23m · 2210: las fichas o el cliente de Cegid del % no están: PARA.', r.codigo; end if;
    if v_q.archived_at is not null or v_s.archived_at is not null then raise exception 'R23m · 2210: una ficha del % está archivada: PARA.', r.codigo; end if;
    if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = r.codigo)
       or exists (select 1 from public.conta_cobro_cliente where party_id in (r.queda, r.se_va) and codigo_cliente is not null) then
      raise exception 'R23m · 2210: el código % o sus fichas ya tienen código: PARA.', r.codigo;
    end if;
    if public._conta_cliente_contabilidad(r.queda) = 0 or public._conta_cliente_contabilidad(r.se_va) > 0 then
      raise exception 'R23m · 2210: en el % la contabilidad no está donde se midió el 30/11: PARA.', r.codigo;
    end if;
    if public.party_nif(v_q.tax_id) is distinct from public.party_nif(g.nif) or public._conta_nif_clase(v_q.tax_id) <> 'nie' or public._conta_nif_clase(v_s.tax_id) <> 'dni' then
      raise exception 'R23m · 2210: en el % la ficha de ERP10 no tiene el NIE de Cegid o la de Sumied no tiene un DNI: PARA.', r.codigo;
    end if;
    if cardinality(array(select unnest(public._conta_nombre_palabras(v_s.name)) intersect select unnest(public._conta_nombre_palabras(g.nombre_fiscal)))) < 3
       or cardinality(array(select unnest(public._conta_nombre_palabras(v_q.name)) intersect select unnest(public._conta_nombre_palabras(g.nombre_fiscal)))) < 3 then
      raise exception 'R23m · 2210: los nombres del % no son claramente de la misma persona: PARA.', r.codigo;
    end if;
    if exists (select 1 from public.conta_cliente_union where deshecho_at is null and (kept_party_id in (r.queda, r.se_va) or gone_party_id in (r.queda, r.se_va))) then
      raise exception 'R23m · 2210: las fichas del % ya se juntaron: PARA.', r.codigo;
    end if;
    if coalesce(g.codigo_postal, '') !~ '^[0-9]{5}$' or nullif(btrim(g.direccion), '') is null then raise exception 'R23m · 2210: Cegid no tiene la dirección entera del %: PARA.', r.codigo; end if;
  end loop;

  -- Juntar, una a una (cada una entera o nada: si una falla, PARA y no queda ninguna).
  for r in select * from (values
      ( 85, '1c7ab2fa-269b-44bf-8d15-054b7ff9f359'::uuid, '96025548-97bb-40bc-90d9-b36e42a34875'::uuid),
      (470, '3f1d2c1e-ce96-4140-9a82-58ed0e93089e'::uuid, 'a9403c35-26d9-48e7-b693-bec52a223231'::uuid),
      (630, '606931bc-9bbf-412f-85d9-9dd2bc425952'::uuid, '1cdcdf48-ee29-439c-bf26-141dc7b704ea'::uuid),
      (697, 'd6355b16-7409-425c-8df9-b745d3da80ea'::uuid, '982629d9-7adf-43b1-a9af-3aacf2d1b1f6'::uuid),
      (701, '34ea56b3-f258-44dc-a478-b026ab6d14e9'::uuid, '06af3c1f-5a21-4ad4-bec7-cf69de4e3d46'::uuid),
      (724, '5e59cdba-1d7b-4a48-ae90-9eabf48f929e'::uuid, 'dffb7f63-f8e4-49e7-96b9-43e8cd121a33'::uuid),
      (742, '4c2d0d99-5705-4477-ad61-8aaacbceaf6a'::uuid, '2ddab084-df2d-469e-9725-c3c507175c86'::uuid),
      (271, '46707570-7e9b-4110-8740-49f9affdd686'::uuid, '941915a8-1ba4-4fdb-841b-580aa7fbd881'::uuid)) x(codigo, queda, se_va) loop
    v_res := public._conta_cliente_juntar(v_e, r.queda, r.se_va,
      format('tanda %s: la misma persona o sociedad (código %s de Cegid), decidido por Julio el 30/11', v_tanda, r.codigo), v_quien, false);
    if (v_res->'queda'->>'id')::uuid <> r.queda then raise exception 'R23m · 2210: en el % no ha quedado la ficha de ERP10: PARA.', r.codigo; end if;
    raise notice 'R23m · 2210: % juntada (% avisos).', r.codigo, jsonb_array_length(v_res->'avisos');
  end loop;

  -- Los dos de NIE a DNI: juntar (queda la de ERP10, con el DNI), atar el código y poner la dirección de Cegid.
  v_n := 0;
  for r in select * from (values
      (363, '19e831af-83db-47fc-8d96-42ce6f0d2af2'::uuid, '818026b9-f469-4381-bf15-971fdae88a9f'::uuid),
      (807, 'b6f007b8-6b89-4652-9f97-e1df0a8547e1'::uuid, '08085c97-9f3b-42cb-a7b2-84877808c946'::uuid)) x(codigo, queda, se_va) loop
    select tax_id into v_dni from public.party where id = r.se_va;
    v_res := public._conta_cliente_juntar(v_e, r.queda, r.se_va,
      format('tanda %s: la misma persona, que pasó de NIE a DNI (código %s de Cegid), decidido por Julio el 30/11', v_tanda, r.codigo), v_quien, false);
    v_union := (v_res->>'union')::uuid;
    if (v_res->'queda'->>'id')::uuid <> r.queda then raise exception 'R23m · 2210: en el % no ha quedado la ficha de ERP10: PARA.', r.codigo; end if;
    -- Lo de antes de atar y poner la dirección, para la vuelta atrás exacta.
    v_guarda := jsonb_build_object('cobro', (select to_jsonb(c) from public.conta_cobro_cliente c where c.company_id = v_e and c.party_id = r.queda),
                                   'fiscal', (select to_jsonb(f) from public.customer_fiscal f where f.party_id = r.queda));
    perform public._conta_cegid_atar(v_e, r.queda, r.codigo, 'a_mano', v_quien);
    select id into v_atado from public.conta_cegid_atado where company_id = v_e and party_id = r.queda and codigo = r.codigo order by at desc, id desc limit 1;
    select * into g from public.conta_cegid_cliente where company_id = v_e and codigo = r.codigo;
    insert into public.customer_fiscal (party_id, account_id) values (r.queda, v_acc) on conflict (party_id) do nothing;
    foreach v_campo in array array['calle', 'cp', 'ciudad', 'provincia'] loop
      v_valor := btrim(case v_campo when 'calle' then g.direccion when 'cp' then g.codigo_postal when 'ciudad' then g.poblacion else g.provincia end);
      select case v_campo when 'calle' then fiscal_street when 'cp' then fiscal_postal_code when 'ciudad' then fiscal_city else fiscal_province end
        into v_antes from public.customer_fiscal where party_id = r.queda;
      continue when v_valor is null or v_valor = '' or v_valor is not distinct from v_antes;
      update public.customer_fiscal set fiscal_street = case when v_campo = 'calle' then v_valor else fiscal_street end,
             fiscal_postal_code = case when v_campo = 'cp' then v_valor else fiscal_postal_code end,
             fiscal_city = case when v_campo = 'ciudad' then v_valor else fiscal_city end,
             fiscal_province = case when v_campo = 'provincia' then v_valor else fiscal_province end, updated_at = now()
       where party_id = r.queda;
      insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por_nombre)
      values (v_acc, v_e, r.queda, v_campo, v_antes, v_valor, 'Cegid', 'Decisión de Julio (30/11): la dirección de Cegid.', 'elegido', v_union, v_quien);
    end loop;
    update public.conta_cliente_union set antes = antes || jsonb_build_object('_tanda', v_guarda || jsonb_build_object('atado', v_atado)) where id = v_union;
    -- Al acabar este: la de ERP10 con el código y el DNI que tenía la de Sumied.
    if not exists (select 1 from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
                    where c.company_id = v_e and c.codigo_cliente = r.codigo and p.id = r.queda and p.tax_id = v_dni and p.archived_at is null) then
      raise exception 'R23m · 2210: el % no ha quedado con su código y su DNI: PARA.', r.codigo;
    end if;
    raise notice 'R23m · 2210: % juntada, atada y con la dirección de Cegid.', r.codigo;
  end loop;

  -- Al acabar: las 8 fichas de ERP10 con su código y el NIF de Cegid; las 8 de la gestoría, archivadas y sin código.
  select count(*) into v_n from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
    join public.conta_cegid_cliente cg on cg.company_id = c.company_id and cg.codigo = c.codigo_cliente
   where c.company_id = v_e and c.codigo_cliente in (85, 470, 630, 697, 701, 724, 742, 271) and p.archived_at is null
     and public.party_nif(p.tax_id) = public.party_nif(cg.nif)
     and p.id in ('1c7ab2fa-269b-44bf-8d15-054b7ff9f359', '3f1d2c1e-ce96-4140-9a82-58ed0e93089e', '606931bc-9bbf-412f-85d9-9dd2bc425952', 'd6355b16-7409-425c-8df9-b745d3da80ea',
                  '34ea56b3-f258-44dc-a478-b026ab6d14e9', '5e59cdba-1d7b-4a48-ae90-9eabf48f929e', '4c2d0d99-5705-4477-ad61-8aaacbceaf6a', '46707570-7e9b-4110-8740-49f9affdd686');
  if v_n <> 8 then raise exception 'R23m · 2210: al acabar, % de las 8 fichas de ERP10 tienen su código y su NIF: PARA.', v_n; end if;
  select count(*) into v_n from public.party p
   where p.id in ('96025548-97bb-40bc-90d9-b36e42a34875', 'a9403c35-26d9-48e7-b693-bec52a223231', '1cdcdf48-ee29-439c-bf26-141dc7b704ea', '982629d9-7adf-43b1-a9af-3aacf2d1b1f6',
                  '06af3c1f-5a21-4ad4-bec7-cf69de4e3d46', 'dffb7f63-f8e4-49e7-96b9-43e8cd121a33', '2ddab084-df2d-469e-9725-c3c507175c86', '941915a8-1ba4-4fdb-841b-580aa7fbd881')
     and p.archived_at is not null and not exists (select 1 from public.conta_cobro_cliente c where c.party_id = p.id);
  if v_n <> 8 then raise exception 'R23m · 2210: al acabar, % de las 8 fichas de la gestoría están archivadas y sin código: PARA.', v_n; end if;
end $juntar$;
