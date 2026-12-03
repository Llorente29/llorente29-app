-- supabase/migrations/20261209T1000_a20j_fichas_430.sql
--
-- A20j · 8 clientes de QBO cuya subcuenta 430 de Cegid está atada en Sumied a OTRA ficha de la misma persona o sociedad.
-- «Emitir las facturas» de noviembre para (03/12, 22:19): «Esa subcuenta ya es de otro tercero, y no es la cuenta común»
-- (company_account_misma_cuenta, al abrir la 430 del cliente en _conta_cobro_cuenta_cliente). Medido el 03/12 (solo lectura):
--   · 144, 146, 263, 359, 418 y 521: la ficha de cobro (Bitrix24) lleva el NIF de su Cegid (el DNI de hoy) y la 430 está atada a
--     la ficha migrada de ERP10 con el NIE antiguo (la de su historia). Se ata la 430 a la ficha de cobro: es el mismo cliente,
--     con su NIF de hoy. La ficha migrada se queda (juntar fichas va aparte).
--   · 220 y 1013: la ficha de cobro NO lleva el NIF de su Cegid (220: un NIE antiguo; 1013: el NIF de la persona, y Cegid
--     factura a su sociedad), y la 430 está atada a la ficha que SÍ lo lleva (de Bitrix24). Como en la A20f: el código pasa a la
--     ficha con el NIF de Cegid (su fila de cobro entera), con el nombre fiscal y la dirección de su Cegid (regla de QBO del
--     24/11: los datos del destinatario son los del ERP), cada campo apuntado; queda apuntado como un «Atar» a mano.
-- Cambio de datos sobre lo que existe. No habla con Cegid, ni con GoCardless, ni con Bitrix24; no manda, no emite.
--
-- Guarda, antes de escribir nada, cliente a cliente: el código en QBO atado (solo) a la ficha de cobro medida; la 430 del código
-- existe, atada como «principal» solo a la otra ficha medida; las dos fichas son de la cuenta; para los 6, la ficha de cobro con
-- el NIF de Cegid y sin 430 propia; para 220 y 1013, la otra con el NIF de Cegid, sin fila de cobro en QBO, y su Cegid con nombre,
-- calle, CP y población. Si algo no es así, PARA sin tocar nada. Al acabar: los 8, con su 430 atada a la ficha de su código, y esa
-- ficha con el NIF de Cegid, calle, CP y población; si no, PARA.
-- Cómo estaban las filas tocadas queda en conta_respaldo_a20j, para la vuelta atrás.
-- Sin la empresa de QBO (staging), no hace nada. Sin NIF, nombres ni direcciones (T11). Nada en el camino del pedido.
--
-- destruye: update sobre company_account_link, conta_cobro_cliente y customer_fiscal; insert en conta_cegid_atado y
-- conta_cliente_dato_cambio. Pide autorizo.
-- Vuelta atrás: supabase/vuelta-atras/20261209T1000_a20j_fichas_430.down.sql

create table if not exists public.conta_respaldo_a20j (
  tabla  text not null,
  fila   text not null,
  antes  jsonb not null,
  at     timestamptz not null default now(),
  primary key (tabla, fila)
);
comment on table public.conta_respaldo_a20j is 'A20j · Cómo estaban, antes de la 1000, los enlaces de 430, las filas de cobro y las fichas fiscales tocadas: para la vuelta atrás.';
alter table public.conta_respaldo_a20j enable row level security;
revoke all on public.conta_respaldo_a20j from public, anon, authenticated;

drop table if exists pg_temp._a20j;
create temp table _a20j (cli int, cobro uuid, otra uuid, que text);
insert into _a20j values
  (144,  'eeb15bbe-be18-438c-b83c-337dc45f52a7', '8f7726d2-5675-4e23-8f1c-7bc50faeb6ea', '430'),
  (146,  '59ce9d72-384c-4d4d-b68c-3dc9dc68232c', 'f65cd466-d64c-46d1-a5da-38e78e5309a3', '430'),
  (263,  '7751a906-2663-4156-96c3-4f133f6ab428', '513c05fc-597c-49f8-b314-11311ca4a160', '430'),
  (359,  '088e1d51-3c32-47ca-9986-12689918232e', '5bf68d3c-01f0-48e7-9c1e-6ee2bb6acaaa', '430'),
  (418,  'f29014b2-61cd-4886-8c38-81dfb0242e60', 'ccb0da16-0c21-4f4f-978e-c85e5d723d34', '430'),
  (521,  '6bec7adc-6d7b-4698-be24-b5aa73e31756', 'bcbb8879-5dad-49fb-9799-b53ba0fe453a', '430'),
  (220,  '30f60cca-8cf4-4c0e-a279-c698978d5acc', '31f7458e-2143-4a82-85b0-ffb9f0d3570a', 'codigo'),
  (1013, 'abf422e5-a0ff-4b76-869c-a8a2b50e3c6f', 'cdb778b5-e653-43a1-874c-0d6d65dc33b6', 'codigo');

do $fichas$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_acc   constant uuid := 'f4e8032d-510a-4e57-914c-4b67732d8655';
  v_quien constant text := 'Julio Gª Colón (03/12, A20j)';
  v_porque constant text := 'Decisión de QBO (24/11): los datos del destinatario son los de Cegid. El código estaba en otra ficha del mismo cliente (A20j).';
  v_lote  uuid := gen_random_uuid();
  x record; k public.conta_cegid_cliente; ft public.customer_fiscal; v_cuenta uuid; v_n int;
begin
  if not exists (select 1 from public.company where id = v_e and account_id = v_acc) then
    raise notice 'A20j · 1000: sin la empresa de QBO, nada que hacer.';
    return;
  end if;

  -- LA GUARDA ENTERA, antes de escribir nada.
  for x in select * from _a20j loop
    select * into k from public.conta_cegid_cliente where company_id = v_e and codigo = x.cli;
    if k.codigo is null or public.party_nif(k.nif) is null then raise exception 'A20j · 1000: el % no está en Cegid con NIF: PARA.', x.cli; end if;
    if (select count(*) from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = x.cli) <> 1
       or not exists (select 1 from public.conta_cobro_cliente where company_id = v_e and codigo_cliente = x.cli and party_id = x.cobro) then
      raise exception 'A20j · 1000: en QBO, el % no está atado (solo) a la ficha de cobro medida: PARA.', x.cli;
    end if;
    if (select count(*) from public.party where id in (x.cobro, x.otra) and account_id = v_acc) <> 2 then
      raise exception 'A20j · 1000: las fichas del % no son de la cuenta: PARA.', x.cli;
    end if;
    select a.id into v_cuenta from public.company_account a where a.company_id = v_e and a.code = '4300' || lpad(x.cli::text, 4, '0') and not a.is_common;
    if v_cuenta is null
       or (select count(*) from public.company_account_link l where l.company_account_id = v_cuenta and l.role = 'principal' and l.entity in ('supplier', 'customer', 'bank_account')) <> 1
       or not exists (select 1 from public.company_account_link l where l.company_account_id = v_cuenta and l.role = 'principal' and l.entity = 'customer' and l.entity_id = x.otra::text) then
      raise exception 'A20j · 1000: la 430 del % no está atada solo a la otra ficha medida: PARA.', x.cli;
    end if;
    if x.que = '430' then
      if not exists (select 1 from public.party where id = x.cobro and tax_id = public.party_nif(k.nif)) then
        raise exception 'A20j · 1000: la ficha de cobro del % no lleva el NIF de Cegid: PARA.', x.cli;
      end if;
      if exists (select 1 from public.company_account_link where company_id = v_e and entity = 'customer' and entity_id = x.cobro::text and role = 'principal') then
        raise exception 'A20j · 1000: la ficha de cobro del % ya tiene subcuenta: PARA.', x.cli;
      end if;
    else
      if not exists (select 1 from public.party where id = x.otra and tax_id = public.party_nif(k.nif)) then
        raise exception 'A20j · 1000: la otra ficha del % no lleva el NIF de Cegid: PARA.', x.cli;
      end if;
      if exists (select 1 from public.conta_cobro_cliente where company_id = v_e and party_id = x.otra) then
        raise exception 'A20j · 1000: la otra ficha del % ya tiene fila de cobro en QBO: PARA.', x.cli;
      end if;
      if not exists (select 1 from public.customer_fiscal where party_id = x.otra) then
        raise exception 'A20j · 1000: la otra ficha del % no tiene ficha fiscal: PARA.', x.cli;
      end if;
      if coalesce(btrim(k.nombre_fiscal), '') = '' or coalesce(btrim(k.direccion), '') = '' or coalesce(btrim(k.codigo_postal), '') !~ '^\d{5}$'
         or coalesce(btrim(k.poblacion), '') = '' then
        raise exception 'A20j · 1000: el % de Cegid no tiene nombre, calle, CP y población: PARA.', x.cli;
      end if;
    end if;
  end loop;

  -- El respaldo, para la vuelta atrás.
  insert into public.conta_respaldo_a20j (tabla, fila, antes)
  select 'company_account_link', l.id::text, to_jsonb(l) from _a20j x join public.company_account a on a.company_id = v_e and a.code = '4300' || lpad(x.cli::text, 4, '0')
    join public.company_account_link l on l.company_account_id = a.id and l.role = 'principal' and l.entity = 'customer' and l.entity_id = x.otra::text
   where x.que = '430'
  union all
  select 'conta_cobro_cliente', c.party_id::text, to_jsonb(c) from _a20j x join public.conta_cobro_cliente c on c.company_id = v_e and c.party_id = x.cobro where x.que = 'codigo'
  union all
  select 'customer_fiscal', f.party_id::text, to_jsonb(f) from _a20j x join public.customer_fiscal f on f.party_id = x.otra where x.que = 'codigo'
  union all select 'lote', v_lote::text, jsonb_build_object('quien', v_quien);

  -- Los 6: la 430, a la ficha de cobro (la de su código, con el NIF de Cegid).
  update public.company_account_link l set entity_id = x.cobro::text
    from _a20j x, public.company_account a
   where x.que = '430' and a.company_id = v_e and a.code = '4300' || lpad(x.cli::text, 4, '0') and l.company_account_id = a.id
     and l.role = 'principal' and l.entity = 'customer' and l.entity_id = x.otra::text;
  get diagnostics v_n = row_count;
  if v_n <> 6 then raise exception 'A20j · 1000: % enlaces de 430 cambiados en vez de 6: PARA.', v_n; end if;

  -- 220 y 1013: el código, a la ficha con el NIF de Cegid, con el nombre y la dirección de Cegid.
  for x in select * from _a20j where que = 'codigo' loop
    select * into k from public.conta_cegid_cliente where company_id = v_e and codigo = x.cli;
    select * into ft from public.customer_fiscal where party_id = x.otra;
    insert into public.conta_cliente_dato_cambio (account_id, company_id, party_id, campo, valor_antes, valor_nuevo, fuente, porque, como, lote, hecho_por, hecho_por_nombre)
    select v_acc, v_e, x.otra, y.campo, y.antes, y.nuevo, 'Cegid', v_porque, 'elegido', v_lote, null, v_quien
      from (values ('nombre', ft.legal_name, btrim(k.nombre_fiscal)), ('calle', ft.fiscal_street, btrim(k.direccion)), ('cp', ft.fiscal_postal_code, btrim(k.codigo_postal)),
                   ('ciudad', ft.fiscal_city, btrim(k.poblacion)), ('provincia', ft.fiscal_province, nullif(btrim(k.provincia), ''))) y(campo, antes, nuevo)
     where y.nuevo is not null and y.nuevo is distinct from y.antes;
    update public.customer_fiscal
       set legal_name = btrim(k.nombre_fiscal), fiscal_street = btrim(k.direccion), fiscal_postal_code = btrim(k.codigo_postal), fiscal_city = btrim(k.poblacion),
           fiscal_province = coalesce(nullif(btrim(k.provincia), ''), fiscal_province), ciudad_confirmada_at = now(), ciudad_confirmada_por = v_quien, updated_at = now()
     where party_id = x.otra;
    update public.conta_cobro_cliente set party_id = x.otra, updated_at = now(), updated_by_name = v_quien
     where company_id = v_e and party_id = x.cobro and codigo_cliente = x.cli;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'A20j · 1000: % filas de cobro del % cambiadas en vez de 1: PARA.', v_n, x.cli; end if;
    insert into public.conta_cegid_atado (company_id, account_id, party_id, codigo, codigo_antes, como, quien)
    values (v_e, v_acc, x.otra, x.cli, null, 'a_mano', v_quien);
  end loop;

  -- Al acabar: los 8, con su 430 atada a la ficha de su código, y esa ficha con el NIF de Cegid, calle, CP y población.
  select count(*) into v_n
    from _a20j x
    join public.conta_cobro_cliente c on c.company_id = v_e and c.codigo_cliente = x.cli
    join public.party p on p.id = c.party_id
    join public.customer_fiscal cf on cf.party_id = p.id
    join public.conta_cegid_cliente k2 on k2.company_id = v_e and k2.codigo = x.cli
    join public.company_account a on a.company_id = v_e and a.code = '4300' || lpad(x.cli::text, 4, '0')
    join public.company_account_link l on l.company_account_id = a.id and l.role = 'principal' and l.entity = 'customer' and l.entity_id = p.id::text
   where p.tax_id = public.party_nif(k2.nif)
     and coalesce(btrim(cf.fiscal_street), '') <> '' and coalesce(btrim(cf.fiscal_postal_code), '') <> '' and coalesce(btrim(cf.fiscal_city), '') <> '';
  if v_n <> 8 then raise exception 'A20j · 1000: después, % de los 8 clientes quedan bien (430, NIF de Cegid y dirección): PARA.', v_n; end if;
  raise notice 'A20j · 1000: los 8 clientes, con su 430 en la ficha de su código y el NIF de Cegid.';
end $fichas$;
drop table if exists pg_temp._a20j;
