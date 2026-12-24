-- supabase/migrations/20261225T0410_7y1o50_noc1_fichas_qbo.sql
--
-- NOC1 · LAS FICHAS DE QBO QUE ESTABAN A MEDIAS O MAL (encargo del 24/12). Solo la empresa de QBO (58e574ec-…). Ni nombres de personas ni NIF aquí (T11).
--
-- Qué hace:
--   1 · Dice qué es cada uno de 11 documentos leídos antes de que la lectura lo preguntara (los 11 vistos en su PDF el 24/12): 6 justificantes de pago, 2 pagos de
--       nómina, 2 veces el mismo pedido y lo que QBO le pide pagar a un cliente, sin ser factura. No aparta ninguno: lo decide la pasada siguiente con la regla de la 0400. Al que se leyó con el N.I.F. de QBO como si
--       fuera el del proveedor (un adeudo del banco) se le quita, y con él la ficha de proveedor equivocada.
--   2 · La ficha de proveedor de QBO, la que usan sus clientes, llevaba de razón social la de una tienda: venía de una subcuenta de Cegid con el N.I.F. de QBO. Se pone
--       la suya. Esa subcuenta (40000022) y su gasto pasan a la ficha de la tienda, que ya existía con su N.I.F. Las 6 facturas antiguas, de antes del 01/10/2026,
--       no se tocan.
--   3 · La cuenta de gasto de 5 proveedores, la que ya se usó con ellos en Cegid (medido el 24/12): comidas, 62900016 (33 pagos de Glovo, 12 facturas y pagos de
--       la panadería, 3 pagos de la cafetería); transporte, 62900015 (59 de Uber, 14 de taxi). A los dos que no tenían subcuenta en QBO, la siguiente libre de la 4100.
--   4 · La dirección de 5, la que trae su propia factura, donde estaba vacía.
-- SIN ANTECEDENTE, NO SE PONE: la cuenta de gasto de la hamburguesería, la de la tienda de ropa y la del Registro Mercantil Central (la suya es un suplido).
--
-- autorizo: 20261225T0410_7y1o50_noc1_fichas_qbo.sql (encargo de Julio del 24/12: «sí, hazlo y encárgate de comprobar que es correcto»).
-- destruye: update en supplier_invoice, supplier y company_account_link. Con su respaldo (conta_respaldo_7y1o50_noc1).
-- No contabiliza ninguna factura ni toca ningún asiento. Nada en el camino del pedido; nada va a clientes ni a Cegid.
-- Vuelta atrás: supabase/vuelta-atras/20261225T0410_7y1o50_noc1_fichas_qbo.down.sql

create table if not exists public.conta_respaldo_7y1o50_noc1 (
  tabla text not null, id uuid not null, antes jsonb, at timestamptz not null default now(), primary key (tabla, id)
);
comment on table public.conta_respaldo_7y1o50_noc1 is
  'NOC1 (24/12) · las filas de QBO como estaban antes de la 20261225T0410; «antes» vacío, las que se crearon. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_7y1o50_noc1 enable row level security;
revoke all on public.conta_respaldo_7y1o50_noc1 from public, anon, authenticated;

do $$
declare
  q constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  qbo_prov constant uuid := '46712468-9f72-4f1d-bb15-dacf09f35751'; tienda constant uuid := '519d7921-1281-4929-9ec5-ac840c3eddd2';
  v_acc uuid; v_plan text; v_dig int; r record; v_cta uuid; v_id uuid; v_code text; n int;
begin
  select account_id into v_acc from public.company where id = q;
  if v_acc is null then raise notice 'NOC1: la empresa de QBO no está en esta base: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_7y1o50_noc1) then raise notice 'NOC1: ya se pasó.'; return; end if;

  -- 1 · Qué es cada documento. El que ya no esté por revisar, o no sea por ese importe, se deja.
  for r in select * from (values
      ('70710308-af31-45ee-a217-062204640c53'::uuid, 2293.20, 'justificante_pago', '2026131'),
      ('e8fabfdc-b0fa-46fc-803a-ff6a9dadbace', 2160.00, 'justificante_pago', '2026132'),
      ('14a4b91c-b3d6-41a4-93f9-11fb7c48b202', 3235.80, 'justificante_pago', '2026122'),
      ('9fff8cf2-6c63-4c5c-8c25-2989cb89c658', 355.82, 'justificante_pago', 'LNPP0007817'),
      ('2386e7c1-e77d-4dda-a197-31b5d03d968b', 29.13, 'justificante_pago', null),
      ('1d4bd394-6dfc-4eef-aa0d-a2904db36d92', 200.00, 'justificante_pago', null),
      ('18a29be7-ed1f-4c5d-8660-5ddbe48343ba', 1291.12, 'nomina', null),
      ('a7d548f7-02d8-416d-96af-5b8625c80b0f', 1663.42, 'nomina', null),
      ('c314e91e-53e0-4e2b-b67d-eb9fcbfe2346', 117.96, 'pedido', null),
      ('136de289-589e-4c3a-b2a5-357e1254aebc', null, 'pedido', null),
      ('8cd48293-9ce6-4c49-808a-8fbb02bbb6a6', 456.23, 'presupuesto', null)) x(id, total, que, paga) loop
    insert into public.conta_respaldo_7y1o50_noc1 (tabla, id, antes)
    select 'supplier_invoice', v.id, jsonb_build_object('supplier_id', v.supplier_id, 'reading', v.reading) from public.supplier_invoice v
     where v.id = r.id and v.company_id = q and v.status = 'en_revision' and v.discarded_at is null and v.journal_entry_id is null and v.reading ? 'factura' and v.grand_total is not distinct from r.total;
    if not found then raise notice 'NOC1: % ya no está como se midió: se deja.', left(r.id::text, 8); continue; end if;
    update public.supplier_invoice v
       set reading = jsonb_set(v.reading, '{factura}', (v.reading -> 'factura') || jsonb_build_object('queEs', r.que, 'pagaLa', r.paga)), updated_at = now()
     where v.id = r.id;
  end loop;
  -- El adeudo que se leyó con el N.I.F. de QBO como si fuera el del proveedor.
  update public.supplier_invoice v
     set supplier_id = null, reading = jsonb_set(v.reading, '{factura,proveedor,nif}', 'null'::jsonb), updated_at = now()
   where v.id = '9fff8cf2-6c63-4c5c-8c25-2989cb89c658' and v.supplier_id = qbo_prov and exists (select 1 from public.conta_respaldo_7y1o50_noc1 b where b.id = v.id);

  -- 2 · La ficha de QBO y la de la tienda.
  if not exists (select 1 from public.supplier s join public.company c on c.id = q where s.id = qbo_prov and s.account_id = v_acc and public._conta_nif_clave(s.tax_id) = public._conta_nif_clave(c.tax_id))
     or not exists (select 1 from public.supplier s where s.id = tienda and s.account_id = v_acc and s.archived_at is null) then
    raise exception 'NOC1: la ficha de QBO o la de la tienda no son las medidas: no se cambia nada.';
  end if;
  insert into public.conta_respaldo_7y1o50_noc1 (tabla, id, antes)
  select 'supplier', s.id, jsonb_build_object('legal_name', s.legal_name) from public.supplier s where s.id = qbo_prov;
  update public.supplier set legal_name = name, updated_at = now() where id = qbo_prov;
  for r in select k.id, k.role, a.code from public.company_account_link k join public.company_account a on a.id = k.company_account_id
            where k.company_id = q and k.entity = 'supplier' and k.entity_id = qbo_prov::text loop
    if not exists (select 1 from public.company_account_link k where k.company_id = q and k.entity = 'supplier' and k.entity_id = tienda::text and k.role = r.role) then
      insert into public.conta_respaldo_7y1o50_noc1 (tabla, id, antes) values ('company_account_link', r.id, jsonb_build_object('entity_id', qbo_prov));
      update public.company_account_link set entity_id = tienda::text where id = r.id;
      insert into public.company_account_log (account_id, company_id, que, code, detalle, antes, despues, source, done_by_name)
      values (v_acc, q, 'enlace_cambiado', r.code, format('La %s pasa de la ficha de la propia empresa a la de su proveedor.', r.code),
              jsonb_build_object('code', r.code, 'entity_id', qbo_prov), jsonb_build_object('code', r.code, 'entity', 'supplier', 'entity_id', tienda, 'role', r.role), 'manual', 'Sumied');
    end if;
  end loop;

  -- 3 · La cuenta de gasto, la que ya se usó, y la subcuenta de quien no la tenía.
  select a.plan, length(a.code) into v_plan, v_dig from public.company_account a where a.company_id = q limit 1;
  for r in select x.prov, x.gasto, s.name from (values
      ('cd2ed33c-1aec-4668-a51c-75f616340523'::uuid, '62900016'), ('92fe5bb5-baaa-42b2-a1b2-fdf8582d9a42', '62900016'), ('36ef8b84-7564-4a6b-a0fa-18f808c33090', '62900016'),
      ('a3bf0b03-7fa5-4145-bc92-0432fc974f80', '62900015'), ('b09f3eb2-ff9e-4072-b8d5-80f9c95790b5', '62900015')) x(prov, gasto)
      join public.supplier s on s.id = x.prov and s.account_id = v_acc and s.archived_at is null loop
    if not exists (select 1 from public.company_account_link k where k.company_id = q and k.entity = 'supplier' and k.entity_id = r.prov::text and k.role = 'principal') then
      v_code := public.company_account_siguiente(q, '4100', v_dig);
      insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
      values (v_acc, q, v_plan, v_code, '4100', 'Acreedores · ' || r.name, 'own', 'manual', 'Sumied') returning id into v_cta;
      insert into public.conta_respaldo_7y1o50_noc1 (tabla, id) values ('company_account', v_cta);
      insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
      values (v_acc, q, v_cta, 'supplier', r.prov::text, 'principal', 'manual') returning id into v_id;
      insert into public.conta_respaldo_7y1o50_noc1 (tabla, id) values ('company_account_link', v_id);
      insert into public.company_account_log (account_id, company_id, que, code, detalle, despues, source, done_by_name)
      values (v_acc, q, 'subcuenta_creada', v_code, format('Subcuenta %s · %s, bajo la 4100.', v_code, r.name), jsonb_build_object('code', v_code, 'entity', 'supplier', 'entity_id', r.prov), 'manual', 'Sumied');
    end if;
    if not exists (select 1 from public.company_account_link k where k.company_id = q and k.entity = 'supplier' and k.entity_id = r.prov::text and k.role = 'gasto') then
      select a.id into v_cta from public.company_account a where a.company_id = q and a.code = r.gasto and a.status = 'activa';
      if v_cta is null then raise exception 'NOC1: la % no está activa en QBO: no se cambia nada.', r.gasto; end if;
      insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
      values (v_acc, q, v_cta, 'supplier', r.prov::text, 'gasto', 'manual') returning id into v_id;
      insert into public.conta_respaldo_7y1o50_noc1 (tabla, id) values ('company_account_link', v_id);
      insert into public.company_account_log (account_id, company_id, que, code, detalle, despues, source, done_by_name)
      values (v_acc, q, 'enlace_cambiado', r.gasto, format('Cuenta de gasto de %s: la que ya se usaba con él en Cegid.', r.name), jsonb_build_object('code', r.gasto, 'entity', 'supplier', 'entity_id', r.prov, 'role', 'gasto'), 'manual', 'Sumied');
    end if;
  end loop;

  -- 4 · La dirección que trae su factura, donde estaba vacía. La de Uber estaba entera en la calle.
  for r in select x.* from (values
      ('cd2ed33c-1aec-4668-a51c-75f616340523'::uuid, 'Camino de la Zarzuela, 1', '28023', 'Madrid', 'Madrid'),
      ('92fe5bb5-baaa-42b2-a1b2-fdf8582d9a42', 'C/ Llull, 108', '08005', 'Barcelona', 'Barcelona'),
      ('15786268-61b1-4463-a00f-3a6399d391f7', 'Avda. Europa, 26, Ática VII, edificio 7', '28224', 'Pozuelo de Alarcón', 'Madrid'),
      ('ca7abb53-eb6c-48db-8aa6-17f809e0088e', 'C/ Príncipe de Vergara, 94', '28006', 'Madrid', 'Madrid'),
      ('a3bf0b03-7fa5-4145-bc92-0432fc974f80', 'Burgerweeshuispad 301', '1076 HR', 'Amsterdam', null)) x(prov, calle, cp, ciudad, provincia)
      join public.supplier s on s.id = x.prov and s.account_id = v_acc
     where s.fiscal_postal_code is null and s.fiscal_city is null and (s.fiscal_street is null or s.fiscal_street like x.calle || '%') loop
    insert into public.conta_respaldo_7y1o50_noc1 (tabla, id, antes)
    select 'supplier', s.id, jsonb_build_object('fiscal_street', s.fiscal_street, 'fiscal_postal_code', s.fiscal_postal_code, 'fiscal_city', s.fiscal_city, 'fiscal_province', s.fiscal_province) from public.supplier s where s.id = r.prov;
    update public.supplier set fiscal_street = r.calle, fiscal_postal_code = r.cp, fiscal_city = r.ciudad, fiscal_province = coalesce(fiscal_province, r.provincia), updated_at = now() where id = r.prov;
  end loop;

  select count(*) into n from public.conta_respaldo_7y1o50_noc1;
  raise notice 'NOC1: % filas cambiadas o creadas, con su respaldo.', n;
end $$;
