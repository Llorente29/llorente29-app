-- supabase/migrations/20261209T1300_a20m_clientes_1260_1262.sql
--
-- A20m · Tres cobros de noviembre de QBO pagan facturas de Cegid de noviembre (antes de que facturara Sumied) de clientes
-- que en Sumied no tienen ficha atada a su código: «Preparar los cobros de noviembre» los deja en «Pendiente de revisar»
-- con «No se sabe de qué cliente es» (04/12, 07:13), y sin ellos noviembre no cuadra y no sale nada a ERP10:
--   · 04/11, 48,40 € (tarjeta) → factura 2026/1/2741 del cliente 1260 de Cegid;
--   · 05/11, 60,00 € (tarjeta) → factura 2026/1/2743 del cliente 1261;
--   · 17/11, 1.089,00 € (banco) → factura 2026/1/2745 del cliente 1262.
-- Medido (solo lectura): 1260 y 1261 tienen ficha en Sumied (migrada de ERP10, con el NIF de su Cegid) sin código de QBO; el
-- 1262 no tiene ficha. Esta tanda:
--   1 · ata el 1260 y el 1261 a su ficha (la del NIF de su Cegid), como «Atar» a mano (_conta_cegid_atar);
--   2 · crea la ficha del 1262 con los datos de su Cegid (como la A20e con el 1274: party, papel «customer», customer_fiscal
--       con nombre, NIF, dirección y correo de Cegid), con un id fijo, y la ata al 1262.
-- No toca los cobros ni sus asientos: se vuelven a preparar con «Preparar los cobros de noviembre» (nada dos veces).
-- No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
-- Guarda, antes de escribir nada: los tres códigos en Cegid con NIF, nombre y dirección; ninguno atado en QBO; 1260 y 1261
-- con exactamente una ficha de la cuenta con su NIF y sin fila de cobro en QBO; el 1262 sin ficha con su NIF y el id fijo
-- libre. Si algo no es así, PARA sin tocar nada. Al acabar: los tres atados a una ficha con el NIF de su Cegid; si no, PARA.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF, nombres ni direcciones (T11). Nada en el camino del pedido.
--
-- destruye: nada se cambia ni se borra; insert en party, party_role, customer_fiscal, conta_cobro_cliente y conta_cegid_atado.
-- Vuelta atrás: supabase/vuelta-atras/20261209T1300_a20m_clientes_1260_1262.down.sql

do $clientes$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_p1262 constant uuid := '98031ef0-a398-4221-a4ad-e0e6ebae7bf9';
  v_quien constant text := 'Julio Gª Colón (04/12, A20m)';
  k public.conta_cegid_cliente; v_cod int; v_p uuid; v_nif text; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A20m · 1300: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  foreach v_cod in array array[1260, 1261, 1262] loop
    select * into k from public.conta_cegid_cliente where company_id = v_e and codigo = v_cod;
    v_nif := public.party_nif(k.nif);
    if k.codigo is null or v_nif is null or coalesce(btrim(k.nombre_fiscal), '') = '' or coalesce(btrim(k.direccion), '') = ''
       or coalesce(btrim(k.codigo_postal), '') !~ '^\d{5}$' or coalesce(btrim(k.poblacion), '') = '' then
      raise exception 'A20m · 1300: el % no está en Cegid con NIF, nombre y dirección: PARA.', v_cod;
    end if;
    if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = v_cod) then
      raise exception 'A20m · 1300: el % ya está atado en QBO: PARA.', v_cod;
    end if;
    if v_cod in (1260, 1261) then
      if (select count(*) from public.party where account_id = v_acc and tax_id = v_nif) <> 1 then
        raise exception 'A20m · 1300: el % no tiene exactamente una ficha con el NIF de su Cegid: PARA.', v_cod;
      end if;
      if exists (select 1 from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
                  where c.company_id = v_e and p.account_id = v_acc and p.tax_id = v_nif) then
        raise exception 'A20m · 1300: la ficha del % ya tiene fila de cobro en QBO: PARA.', v_cod;
      end if;
    else
      if exists (select 1 from public.party where account_id = v_acc and tax_id = v_nif) or exists (select 1 from public.party where id = v_p1262) then
        raise exception 'A20m · 1300: el 1262 ya tiene ficha, o el id fijo no está libre: PARA.';
      end if;
    end if;
  end loop;

  -- 1 · 1260 y 1261: a su ficha.
  foreach v_cod in array array[1260, 1261] loop
    select * into k from public.conta_cegid_cliente where company_id = v_e and codigo = v_cod;
    select id into v_p from public.party where account_id = v_acc and tax_id = public.party_nif(k.nif);
    perform public._conta_cegid_atar(v_e, v_p, v_cod, 'a_mano', v_quien);
  end loop;

  -- 2 · 1262: su ficha, con los datos de su Cegid, y atada.
  select * into k from public.conta_cegid_cliente where company_id = v_e and codigo = 1262;
  v_nif := public.party_nif(k.nif);
  insert into public.party (id, account_id, name, tax_id, source, created_by, created_by_name)
  values (v_p1262, v_acc, btrim(k.nombre_fiscal), v_nif, 'manual', null, v_quien);
  insert into public.party_role (account_id, party_id, role, created_by) values (v_acc, v_p1262, 'customer', null);
  insert into public.customer_fiscal (party_id, account_id, legal_name, tax_id_type, country_code, entity_kind, operation_scope,
                                      fiscal_street, fiscal_postal_code, fiscal_city, fiscal_province, email)
  values (v_p1262, v_acc, btrim(k.nombre_fiscal), 'nif_es', 'ES', case when v_nif ~ '^[ABCDEFGHJNPQRSUVW]' then 'company' end, 'domestic',
          btrim(k.direccion), btrim(k.codigo_postal), btrim(k.poblacion), nullif(btrim(k.provincia), ''), nullif(btrim(k.email), ''));
  perform public._conta_cegid_atar(v_e, v_p1262, 1262, 'a_mano', v_quien);

  -- Al acabar: los tres atados a una ficha con el NIF de su Cegid.
  select count(*) into v_n from public.conta_cobro_cliente c join public.party p on p.id = c.party_id
    join public.conta_cegid_cliente k2 on k2.company_id = c.company_id and k2.codigo = c.codigo_cliente
   where c.company_id = v_e and c.codigo_cliente in (1260, 1261, 1262) and p.tax_id = public.party_nif(k2.nif);
  if v_n <> 3 then raise exception 'A20m · 1300: después, % de los 3 quedan atados a su ficha: PARA.', v_n; end if;
  raise notice 'A20m · 1300: 1260, 1261 y 1262, atados a su ficha.';
end $clientes$;
