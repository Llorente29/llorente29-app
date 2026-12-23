-- supabase/migrations/20261223T2330_nfn1xc_compras_frango.sql
--
-- FRANGO (1557) · LAS FACTURAS DE COMPRA PENDIENTES DE 2026 QUE ESTÁN CLARAS (23/12). Solo esa empresa (bd73d3ae-…). Ni nombres ni NIF aquí (T11).
-- Julio, 23/12 16:22: «toca empezar a hacer TODO FRANGO, ha de ser una contabilidad perfecta y sin fisuras, lo que afecte a impuesto solo se
-- puede contabilizar con fechas del 4T […]». Son los puntos I5 y T3 de su lista.
--
-- Qué hace, de las 91 facturas «Por revisar»:
--   1 · Contabiliza 61 compras (54.876,94 €; IVA 8.431,88 €): 38 desde el 01/10, con su fecha, y 23 de antes, que no están en Cegid, el 01/10/2026,
--       el primer día abierto (respuesta «es nueva»). La fecha de la factura no cambia. Una lleva retención del 15 % (120,00 €): al 111 del 4T.
--   2 · Contabiliza dos abonos del renting (−1.025,60 €; IVA −178,00 €) y la devolución de su fianza (−700,51 €, contra la 26000000, sin IVA).
--   3 · Quita el gasto que se apuntó con el recibo del banco de dos de esas facturas de luz (851,16 € en la 62900000 y 1.178,85 € en la 62800000):
--       un asiento del 01/10 lo lleva a la cuenta del proveedor, que queda saldada. Sin él, el gasto estaría dos veces.
--   4 · A nueve que YA están en Cegid les pone la respuesta «ya estaba»: no se contabilizan nunca (16.267,63 €).
-- Las otras 18 no se tocan: ventas que entraron como compra, las de fuera de España, y las que tienen dudas en su papel.
--
-- PARA, sin tocar nada, si algo no es lo medido el 23/12: el estado o el importe de cualquiera de las 73, una de las 64 que ya esté en Cegid o en
-- Sumied, una de las nueve que no lo esté, o si los asientos no suman lo de arriba.
--
-- autorizo: 20261223T2330_nfn1xc_compras_frango.sql (el encargo de Julio, 23/12 16:22).
-- destruye: update en supplier_invoice. Por eso pide autorizo. Con su respaldo (conta_respaldo_nfn1xc_compras). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en Cegid. Una compra mal puesta se anula en su ficha. Cómo
-- estaban las 73 queda en el respaldo.

create table if not exists public.conta_respaldo_nfn1xc_compras (
  invoice_id uuid primary key,
  que        text not null check (que in ('compra', 'abono', 'fianza', 'ya_estaba')),
  antes      jsonb not null,
  entry_id   uuid,
  at         timestamptz not null default now()
);
comment on table public.conta_respaldo_nfn1xc_compras is
  'Frango · las compras pendientes de 2026 (23/12): cada factura como estaba antes de la 20261223T2330, y el asiento que le hizo. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_nfn1xc_compras enable row level security;
revoke all on public.conta_respaldo_nfn1xc_compras from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e     constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_local constant uuid := '3289d173-e15c-4047-a6be-f2bf9d951ee8';   -- su único local
  v_quien constant text := 'Claude (encargo de Julio, 23/12)';
  v_c public.company; r record; t record; v_n int; v_suma numeric; v_x numeric; v_r jsonb; v_entry uuid; v_lineas jsonb;
  v_prov text; v_gasto text; v_472 text; v_tipo uuid; v_party uuid; v_marca text; v_abono boolean; v_antes text; v_despues text;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · compras: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_nfn1xc_compras) then raise exception 'Frango · compras: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;

  -- Como proceso del servidor: validar una recibida pregunta de quién es (conta_de_quien_es), y sin sesión solo contesta a ese.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  create temp table _nf on commit drop as
  select * from (values
    -- 23 de antes del 01/10, que no están en Cegid (11.262,62)
    ('43e524d9-1241-4235-9472-2f2d542f651b'::uuid, 61.94, 'compra'), ('83bb4905-731b-4933-8e7a-20db9854de14'::uuid, 63.60, 'compra'),
    ('eafb82b7-ad82-44cb-983b-4a2f6a4cb1ea'::uuid, 63.60, 'compra'), ('818420ca-652e-4787-aea7-86ad6231307d'::uuid, 63.60, 'compra'),
    ('7d8c6aab-8646-4832-80fd-7007850bdddd'::uuid, 51.80, 'compra'), ('76160cf6-775a-4374-b126-08bad455f4d1'::uuid, 63.60, 'compra'),
    ('f6444309-1d5c-4ec3-8e2a-42201b4ed618'::uuid, 848.00, 'compra'), ('b1becbf4-694e-4233-a069-fe739a158a8b'::uuid, 63.60, 'compra'),
    ('72c62607-ac11-437b-995e-646b2525fcd0'::uuid, 51.80, 'compra'), ('c48333c8-c1aa-4385-8e45-486bb966df4a'::uuid, 851.16, 'compra'),
    ('0552b49a-3bc9-4de8-911d-7bf6056da0cc'::uuid, 63.60, 'compra'), ('ba508e65-2de9-4e23-b0e4-d6cf8970be19'::uuid, 199.65, 'compra'),
    ('b5633136-0d63-4d21-802e-d98cca39f162'::uuid, 51.80, 'compra'), ('bf4f41e3-8077-4661-98f8-4b391fa9488a'::uuid, 1178.85, 'compra'),
    ('28a07c89-203f-4481-9339-4a6123f698db'::uuid, 63.60, 'compra'), ('07a683a2-5541-4374-8dcd-aae0ac650d07'::uuid, 51.80, 'compra'),
    ('05d7a964-8803-417c-ac19-5b2b17a58f14'::uuid, 847.35, 'compra'), ('19cd37d0-24a4-4c72-bd7e-ce046e1381ff'::uuid, 63.60, 'compra'),
    ('6525a03a-ecf0-4df5-97ac-8c629950c99a'::uuid, 3881.92, 'compra'), ('698b31f7-68d1-488a-b25c-e36ec24ed9ee'::uuid, 368.55, 'compra'),
    ('207db888-7220-4535-ab5a-a8c974de6f04'::uuid, 302.23, 'compra'), ('4766c045-82c2-4929-b857-1d59ba2465dd'::uuid, 905.58, 'compra'),
    ('a026e4a1-7b43-4d3c-a0f5-d73ac910a00b'::uuid, 1101.39, 'compra'),
    -- 11 de octubre (20.298,09)
    ('9431d03f-bf14-4f99-b763-ecded5297107'::uuid, 835.19, 'compra'), ('401115ed-ec9f-4e7f-ac71-1484cc7219f2'::uuid, 1746.92, 'compra'),
    ('b5b61b2c-bffa-44db-bfd4-4bd4f2a87bcf'::uuid, 141.81, 'compra'), ('44227579-7c45-44b0-8203-77e1e5b30a98'::uuid, 70.78, 'compra'),
    ('2b7aadc2-d561-49d2-b295-e267fcc61e41'::uuid, 1053.42, 'compra'), ('d9083091-7b51-4c95-9816-bcbab090dd9a'::uuid, 4485.68, 'compra'),
    ('84d60078-0d52-4b90-b4e1-b7698aeabe80'::uuid, 1392.32, 'compra'), ('cc025e44-7194-496c-b083-b9a1b38478fe'::uuid, 1559.17, 'compra'),
    ('d856b05e-a68f-4348-a816-decef382e86a'::uuid, 387.59, 'compra'), ('ec058517-4d9f-4099-ba0f-e5e86cf4b7fa'::uuid, 163.35, 'compra'),
    ('61375ef2-4ef1-4f0e-9918-cb0e834a49c1'::uuid, 8461.86, 'compra'),
    -- 20 de noviembre (19.779,35)
    ('48dfba38-f92d-4c2d-a933-979d6d6dbcb7'::uuid, 70.93, 'compra'), ('e695980c-bd8d-447c-aac9-b6836ecd3a2e'::uuid, 1490.64, 'compra'),
    ('9f60ff50-026e-46ba-9f2b-a10f740ca72f'::uuid, 160.20, 'compra'), ('8c53b9a5-0473-4d17-a538-2dc5039e2fdc'::uuid, 810.25, 'compra'),
    ('02f94467-fbaa-4b35-8e1d-bd2445972f7a'::uuid, 1676.66, 'compra'), ('4bb357f9-2ce1-475f-bee8-fb06a64a0850'::uuid, 4217.47, 'compra'),
    ('d9322cc2-accf-4587-b80b-8287de2f6510'::uuid, 1290.45, 'compra'), ('e4b0b99e-1eed-4eea-98b8-39d648e6804d'::uuid, 63.60, 'compra'),
    ('cfa6e0b1-fa0c-409d-9fdf-cd4149e6093a'::uuid, 412.09, 'compra'), ('fe6ebd67-4ef3-4572-b91c-fbd43aefaab0'::uuid, 1249.82, 'compra'),
    ('4669cf63-7bc0-44b9-80fe-6d0cd559bfa4'::uuid, 268.47, 'compra'), ('229f1126-b546-44c5-8501-f5c1d5abb8be'::uuid, 119.79, 'compra'),
    ('30b6f98f-fec4-44f5-bd68-40441c5f7432'::uuid, 372.01, 'compra'), ('60dd4240-7404-4c4a-92cf-7f2a1ff48ead'::uuid, 858.00, 'compra'),
    ('00fc54d4-a79c-4494-8fea-cd91af7c0530'::uuid, 725.34, 'compra'), ('53251c16-10e4-48b0-9159-afe2ee8bbe00'::uuid, 978.44, 'compra'),
    ('5cab15ba-49f9-49ed-91c6-b499a1d221fc'::uuid, 367.23, 'compra'), ('206c945b-0d66-4043-80ac-7edcaf6651db'::uuid, 329.41, 'compra'),
    ('5eea26bc-4bf1-422d-a9a3-77f23ae68a82'::uuid, 164.08, 'compra'), ('277f3c07-3b00-44d1-be76-296c3daf5cb7'::uuid, 4154.47, 'compra'),
    -- 7 de diciembre (3.536,88)
    ('8083e0ee-1d65-465e-9cfe-f0c63bd7eef9'::uuid, 144.04, 'compra'), ('d29eab7e-dcfc-4a5a-ba3b-90bc515b4a5e'::uuid, 236.39, 'compra'),
    ('ae7110cc-a39f-425d-8ef8-62844da30f5a'::uuid, 1492.82, 'compra'), ('5a1b3a77-e035-4b65-937e-9953af315eeb'::uuid, 134.92, 'compra'),
    ('eaff0dc3-338d-4acf-bf99-4d60873d8e9f'::uuid, 240.09, 'compra'), ('47290f8a-dd73-43f7-8e17-57e9eaab22d9'::uuid, 969.67, 'compra'),
    ('ca0827b0-ccdc-4925-b048-8547421491c7'::uuid, 318.95, 'compra'),
    -- el fin del renting, el 09/10: dos abonos y la fianza
    ('b4b135b7-73f0-480a-9232-1e3ea29794c3'::uuid, -190.41, 'abono'), ('e96e4438-6330-4f2a-b69d-f6e1cc02eb9c'::uuid, -835.19, 'abono'),
    ('c48aea1d-8374-4866-8f4c-a8bb9187c5e0'::uuid, -700.51, 'fianza'),
    -- 9 que ya están en Cegid (2/338 a 2/346)
    ('1cff48d5-5ca0-4467-88a6-25267e1c48df'::uuid, 94.82, 'ya_estaba'), ('69482a8d-3fdd-480f-9f5d-4462f11aa90e'::uuid, 1761.97, 'ya_estaba'),
    ('2407cdcd-38f2-4953-8747-97ceb96ff76c'::uuid, 1764.17, 'ya_estaba'), ('065ab206-e597-4453-a6ca-4ee10200fcf3'::uuid, 9.22, 'ya_estaba'),
    ('a6284120-3fa6-402b-86a9-18b056b482c3'::uuid, 1842.37, 'ya_estaba'), ('b57f4aaa-1e1b-4db5-bffd-b489e7eb77a5'::uuid, 1771.12, 'ya_estaba'),
    ('d464af5d-5cf3-47cb-86d0-7c6b1ffdfe86'::uuid, 587.25, 'ya_estaba'), ('b35acb3f-a2a9-4003-b7cd-0e418f32af47'::uuid, 159.54, 'ya_estaba'),
    ('644bfa1d-2a59-41a8-a720-739a5187cee7'::uuid, 8277.17, 'ya_estaba')
  ) x(id, total, que);

  -- Las cuatro quincenas de la plataforma, por el concepto de su papel, como la del 31/10 que ya está contabilizada: comisión, recargo, reparto y anuncios.
  -- Y sus anuncios sueltos, a la misma cuenta de anuncios.
  create temp table _nf_reparto on commit drop as
  select * from (values
    ('6525a03a-ecf0-4df5-97ac-8c629950c99a'::uuid, '62300001', 737.43), ('6525a03a-ecf0-4df5-97ac-8c629950c99a'::uuid, '62300011', 108.90),
    ('6525a03a-ecf0-4df5-97ac-8c629950c99a'::uuid, '62400001', 1793.61), ('6525a03a-ecf0-4df5-97ac-8c629950c99a'::uuid, '62700011', 568.26),
    ('d9083091-7b51-4c95-9816-bcbab090dd9a'::uuid, '62300001', 808.03), ('d9083091-7b51-4c95-9816-bcbab090dd9a'::uuid, '62300011', 98.10),
    ('d9083091-7b51-4c95-9816-bcbab090dd9a'::uuid, '62400001', 1793.41), ('d9083091-7b51-4c95-9816-bcbab090dd9a'::uuid, '62700011', 1007.64),
    ('4bb357f9-2ce1-475f-bee8-fb06a64a0850'::uuid, '62300001', 1034.74), ('4bb357f9-2ce1-475f-bee8-fb06a64a0850'::uuid, '62300011', 92.25),   -- 794,16 de acceso y 240,58 de oferta flash
    ('4bb357f9-2ce1-475f-bee8-fb06a64a0850'::uuid, '62400001', 1557.60), ('4bb357f9-2ce1-475f-bee8-fb06a64a0850'::uuid, '62700011', 800.92),
    ('277f3c07-3b00-44d1-be76-296c3daf5cb7'::uuid, '62300001', 924.87), ('277f3c07-3b00-44d1-be76-296c3daf5cb7'::uuid, '62300011', 104.40),
    ('277f3c07-3b00-44d1-be76-296c3daf5cb7'::uuid, '62400001', 1705.15), ('277f3c07-3b00-44d1-be76-296c3daf5cb7'::uuid, '62700011', 699.03),
    ('cfa6e0b1-fa0c-409d-9fdf-cd4149e6093a'::uuid, '62700011', 340.57)
  ) x(id, cuenta, importe);

  -- LA GUARDA: lo medido el 23/12. ---------------------------------------------------------------------------------------
  perform 1 from public.supplier_invoice i where i.id in (select id from _nf) order by i.id for update;
  for t in select * from (values ('compra', 61, 54876.94), ('abono', 2, -1025.60), ('fianza', 1, -700.51), ('ya_estaba', 9, 16267.63)) x(que, n, suma) loop
    select count(*), sum(k.total) into v_n, v_suma from _nf k join public.supplier_invoice i on i.id = k.id
     where k.que = t.que and i.company_id = v_e and i.status = 'en_revision' and i.grand_total = k.total and i.before_start_answer is null
       and i.tax_base_total + i.tax_total - coalesce(i.withholding_amount, 0) = i.grand_total;
    if v_n <> t.n or v_suma <> t.suma then raise exception 'Frango · compras: de «%» están como el 23/12 % (%), y eran % (%).', t.que, v_n, v_suma, t.n, t.suma; end if;
  end loop;
  -- La retención: solo una, 15 % de profesionales sobre 800,00.
  select count(*), sum(i.withholding_amount) into v_n, v_suma from _nf k join public.supplier_invoice i on i.id = k.id
   where coalesce(i.withholding_amount, 0) <> 0 or i.withholding_rate_id is not null;
  if v_n <> 1 or v_suma <> 120.00 then raise exception 'Frango · compras: con retención hay % (%).', v_n, v_suma; end if;
  -- La regla de oro (Julio, 22/12): ninguna de las 64 está ya en Cegid ni en Sumied. Y las nueve, sí.
  -- Una de alarma sale como repetida de un tique de supermercado que suma lo mismo (51,80 €, 2/375, otro proveedor y otra fecha): no es la misma.
  if public.conta_recibida_repetida('b5633136-0d63-4d21-802e-d98cca39f162') ->> 'asiento' is distinct from '2/375' then
    raise exception 'Frango · compras: la de alarma de agosto ya no se parece solo al 2/375: %', public.conta_recibida_repetida('b5633136-0d63-4d21-802e-d98cca39f162');
  end if;
  select count(*) into v_n from _nf k where k.que <> 'ya_estaba' and k.id <> 'b5633136-0d63-4d21-802e-d98cca39f162' and public.conta_recibida_repetida(k.id) is not null;
  if v_n <> 0 then raise exception 'Frango · compras: % de las 64 ya están en Cegid o en Sumied.', v_n; end if;
  select count(*) into v_n from _nf k where k.que = 'ya_estaba' and public.conta_recibida_repetida(k.id) ->> 'tipo' = 'asiento';
  if v_n <> 9 then raise exception 'Frango · compras: de las nueve que ya estaban en Cegid, están %.', v_n; end if;
  -- Dos con el mismo proveedor y el mismo número entre las 64.
  if exists (select 1 from _nf k join public.supplier_invoice i on i.id = k.id where k.que <> 'ya_estaba'
              group by i.supplier_id, public._conta_numero_clave(i.invoice_number) having count(*) > 1) then
    raise exception 'Frango · compras: hay dos con el mismo proveedor y número entre las 64.';
  end if;
  -- Nadie las ha confirmado a mano como no repetidas (con eso, la comprobación de arriba calla), ninguna lleva un IVA que no se deduzca entero, otra clase de
  -- operación o un día propio para deducirla, ninguna corrige a otra, y los abonos y la fianza están leídos como abonos.
  select count(*) into v_n from _nf k join public.supplier_invoice i on i.id = k.id
   where k.que <> 'ya_estaba' and (i.not_duplicate_confirmed_at is not null or coalesce(i.vat_non_deductible, false) or coalesce(i.vat_deductible_pct, 100) <> 100
     or coalesce(i.vat_operation, 'interior') <> 'interior' or i.deduct_from is not null or i.corrects_invoice_id is not null
     or (i.grand_total < 0) <> (coalesce(i.doc_kind, '') = 'credit_note') or (i.grand_total < 0) <> (k.que in ('abono', 'fianza')));
  if v_n <> 0 then raise exception 'Frango · compras: % de las 64 tienen algo que no estaba el 23/12.', v_n; end if;
  -- Ninguna llevada ya entera a gasto sin pasar por su proveedor (como los dos recibos de la luz, que suman dos facturas y se arreglan en el punto 4).
  select count(*) into v_n from _nf k join public.supplier_invoice i on i.id = k.id
   where k.que = 'compra' and k.id not in ('c48333c8-c1aa-4385-8e45-486bb966df4a', 'bf4f41e3-8077-4661-98f8-4b391fa9488a') and exists (
     select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.voided_at is null
       join public.company_account a on a.id = l.company_account_id
      where l.company_id = v_e and a.code ~ '^6' and l.debit = i.grand_total and i.tax_total <> 0 and j.entry_date >= i.invoice_date - 5);
  if v_n <> 0 then raise exception 'Frango · compras: % de las 64 podrían estar ya en gasto por su total.', v_n; end if;
  -- El reparto de las de la plataforma suma sus bases.
  if exists (select 1 from (select id, sum(importe) s from _nf_reparto group by id) x join public.supplier_invoice i on i.id = x.id where i.tax_base_total <> x.s) then
    raise exception 'Frango · compras: un reparto de la plataforma no suma su base.';
  end if;
  -- El gasto de los dos recibos de la luz sigue donde estaba (13/07 y 12/08).
  select count(*) into v_n from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
   where j.company_id = v_e and j.status = 'validado' and j.voided_at is null and j.series = 3
     and (j.number, j.entry_date, a.code, l.debit) in ((1953, date '2026-07-13', '62900000', 851.16), (2479, date '2026-08-12', '62800000', 1178.85));
  if v_n <> 2 then raise exception 'Frango · compras: los recibos de la luz en gasto son % y no 2.', v_n; end if;
  -- La fianza del renting sigue en su cuenta.
  select coalesce(sum(l.debit - l.credit), 0) into v_x from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado'
    join public.company_account a on a.id = l.company_account_id where l.company_id = v_e and a.code = '26000000';
  if v_x <> 700.51 then raise exception 'Frango · compras: la 26000000 tiene % y no 700,51.', v_x; end if;

  select count(distinct j.id) || ' · ' || sum(l.debit) into v_antes from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = v_e and j.status = 'validado' and j.entry_date < date '2026-10-01';

  insert into public.conta_respaldo_nfn1xc_compras (invoice_id, que, antes) select i.id, k.que, to_jsonb(i) from _nf k join public.supplier_invoice i on i.id = k.id;

  -- 1 · LAS RESPUESTAS ---------------------------------------------------------------------------------------------------
  update public.supplier_invoice i
     set before_start_answer = case when k.que = 'ya_estaba' then 'ya_estaba' else 'es_nueva' end,
         before_start_answered_at = now(), before_start_answered_by_name = v_quien, updated_at = now()
    from _nf k where k.id = i.id and i.invoice_date < date '2026-10-01';
  get diagnostics v_n = row_count;
  if v_n <> 32 then raise exception 'Frango · compras: de antes del 01/10 son % y no 32.', v_n; end if;
  update public.supplier_invoice set not_duplicate_confirmed_at = now(), not_duplicate_confirmed_by_name = v_quien, updated_at = now()
   where id = 'b5633136-0d63-4d21-802e-d98cca39f162';

  -- 2 · LA CUENTA DE GASTO DE LOS TRES PROVEEDORES QUE NO LA TIENEN: el aceite, la reparación del aire y el profesional.
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select v_c.account_id, v_e, a.id, 'supplier', i.supplier_id::text, 'gasto', 'manual'
    from (values ('207db888-7220-4535-ab5a-a8c974de6f04'::uuid, '60000000'), ('ba508e65-2de9-4e23-b0e4-d6cf8970be19'::uuid, '62200000'),
                 ('f6444309-1d5c-4ec3-8e2a-42201b4ed618'::uuid, '62300000')) x(id, cuenta)
    join public.supplier_invoice i on i.id = x.id join public.company_account a on a.company_id = v_e and a.code = x.cuenta
  on conflict (company_id, entity, entity_id, role) do nothing;

  -- 3 · LAS 64 -----------------------------------------------------------------------------------------------------------
  for r in select k.que, i.*, s.name as proveedor from _nf k join public.supplier_invoice i on i.id = k.id join public.supplier s on s.id = i.supplier_id
            where k.que <> 'ya_estaba' order by i.invoice_date, i.code loop
    v_abono := r.grand_total < 0;
    v_prov := null; v_gasto := null; v_party := null;
    select a.code into v_prov from public.company_account_link l join public.company_account a on a.id = l.company_account_id
     where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = r.supplier_id::text and l.role = 'principal';
    select a.code into v_gasto from public.company_account_link l join public.company_account a on a.id = l.company_account_id
     where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = r.supplier_id::text and l.role = 'gasto';
    select p.party_id into v_party from public.party_role p where p.account_id = v_c.account_id and p.role = 'supplier' and p.supplier_id = r.supplier_id limit 1;
    if v_prov is null or v_party is null or (v_gasto is null and not exists (select 1 from _nf_reparto x where x.id = r.id)) then
      raise exception 'Frango · compras: a % le falta su cuenta, su gasto o su ficha.', r.code;
    end if;
    -- Las quincenas de la plataforma llevan su marca, como la del 31/10.
    v_marca := case when (select count(*) from _nf_reparto x where x.id = r.id) > 1 then public._conta_comision_datos(r.id) ->> 'marca' end;
    if r.que = 'fianza' then v_gasto := '26000000'; end if;

    -- El gasto por la base.
    select jsonb_agg(jsonb_build_object('cuenta', g.cuenta, 'debe', case when v_abono then 0 else abs(g.importe) end, 'haber', case when v_abono then abs(g.importe) else 0 end,
             'concepto', null, 'local_id', v_local, 'comun', false, 'marca_id', v_marca, 'tercero_id', null, 'documento', r.invoice_number, 'iva', null, 'retencion', null) order by g.cuenta)
      into v_lineas
      from (select x.cuenta, x.importe from _nf_reparto x where x.id = r.id
            union all select v_gasto, r.tax_base_total where not exists (select 1 from _nf_reparto x where x.id = r.id)) g;
    -- Cada 472 por su cuota, la del papel.
    if r.que <> 'fianza' then
      for t in select x.vat_pct, x.base, x.vat_amount from public.supplier_invoice_tax x where x.supplier_invoice_id = r.id order by x.vat_pct loop
        v_tipo := null; v_472 := null;
        select tr.id, a.code into v_tipo, v_472 from public.tax_rate tr
          join public.company_account_link l on l.company_id = v_e and l.entity = 'tax_rate' and l.entity_id = tr.id::text and l.role = 'soportado'
          join public.company_account a on a.id = l.company_account_id
         where tr.is_system and tr.treatment = 'taxed' and tr.rate = t.vat_pct and tr.territory = 'peninsula_baleares';
        if v_472 is null or t.vat_amount = 0 then raise exception 'Frango · compras: % lleva un tipo de IVA (%) que no se esperaba.', r.code, t.vat_pct; end if;
        v_lineas := v_lineas || jsonb_build_object('cuenta', v_472, 'debe', case when v_abono then 0 else abs(t.vat_amount) end, 'haber', case when v_abono then abs(t.vat_amount) else 0 end,
          'concepto', null, 'local_id', v_local, 'comun', false, 'marca_id', v_marca, 'tercero_id', null, 'documento', r.invoice_number,
          'iva', jsonb_build_object('tipo_id', v_tipo, 'base', abs(t.base), 'libro', 'received', 'deducible', 'yes', 'facturas', 1), 'retencion', null);
      end loop;
    end if;
    -- La retención, en la cuenta de profesionales que ya usa Cegid (2/87).
    if coalesce(r.withholding_amount, 0) <> 0 then
      v_lineas := v_lineas || jsonb_build_object('cuenta', '47510015', 'debe', 0, 'haber', r.withholding_amount, 'concepto', null, 'local_id', v_local, 'comun', false,
        'tercero_id', null, 'documento', r.invoice_number, 'iva', null,
        'retencion', jsonb_build_object('tipo_id', r.withholding_rate_id, 'base', r.tax_base_total, 'modelo', '111'));
    end if;
    -- El proveedor por el total.
    v_lineas := v_lineas || jsonb_build_object('cuenta', v_prov, 'debe', case when v_abono then abs(r.grand_total) else 0 end, 'haber', case when v_abono then 0 else abs(r.grand_total) end,
      'concepto', null, 'local_id', v_local, 'comun', false, 'marca_id', v_marca, 'tercero_id', v_party, 'documento', r.invoice_number, 'iva', null, 'retencion', null);

    update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = r.id;
    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', 2, 'fecha', r.invoice_date, 'concepto', format('%s %s · %s', case r.que when 'abono' then 'Abono' when 'fianza' then 'Devolución de fianza' else 'Factura' end, r.proveedor, r.invoice_number),
        'source_type', 'supplier_invoice', 'source_id', r.id, 'confianza', 'seguro',
        'porque', case r.que when 'fianza' then 'Devuelven la fianza del renting, que estaba en su cuenta. No lleva IVA.' else 'Gasto por su tipo, IVA por tipo y el total a su cuenta.' end,
        'razones', jsonb_build_array(jsonb_build_object('decision', 'Encargo de Julio del 23/12', 'porque', 'No está en Cegid ni en Sumied: comprobado por número, proveedor, importe y fecha.')),
        'party_id', v_party, 'documento', r.invoice_number),
      v_lineas, null, v_quien, null);
    v_entry := nullif(v_r ->> 'id', '')::uuid;
    if v_entry is null or coalesce((v_r ->> 'existente')::boolean, false) then raise exception 'Frango · compras: el asiento de % no ha salido (%).', r.code, v_r; end if;
    begin
      perform public._journal_entry_validar(v_entry, v_quien);
    exception when others then
      raise exception 'Frango · compras: % no se valida: %', r.code, sqlerrm;
    end;
    update public.conta_respaldo_nfn1xc_compras set entry_id = v_entry where invoice_id = r.id;
  end loop;

  -- 4 · EL GASTO DE LOS DOS RECIBOS DE LA LUZ, A SU PROVEEDOR ------------------------------------------------------------
  select p.party_id into v_party from public.party_role p join public.supplier_invoice i on i.supplier_id = p.supplier_id
   where i.id = 'c48333c8-c1aa-4385-8e45-486bb966df4a' and p.account_id = v_c.account_id and p.role = 'supplier' limit 1;
  v_r := public._journal_entry_proponer(v_e,
    jsonb_build_object('series', 3, 'fecha', '2026-10-01', 'concepto', 'Recibos de luz de 13/07 y 12/08: de gasto a su proveedor', 'source_type', 'manual', 'confianza', 'seguro',
      'porque', 'Sus facturas entran el 01/10 con su IVA. El recibo se había llevado entero a gasto: sin esto, el gasto estaría dos veces.', 'razones', '[]'::jsonb),
    jsonb_build_array(
      jsonb_build_object('cuenta', '41000035', 'debe', 2030.01, 'haber', 0, 'concepto', null, 'local_id', v_local, 'comun', false, 'tercero_id', v_party),
      jsonb_build_object('cuenta', '62900000', 'debe', 0, 'haber', 851.16, 'concepto', 'Recibo del 13/07 (asiento 3/1953)', 'local_id', v_local, 'comun', false),
      jsonb_build_object('cuenta', '62800000', 'debe', 0, 'haber', 1178.85, 'concepto', 'Recibo del 12/08 (asiento 3/2479)', 'local_id', v_local, 'comun', false)),
    null, v_quien, null);
  perform public._journal_entry_validar((v_r ->> 'id')::uuid, v_quien);

  -- LO QUE HA SALIDO -----------------------------------------------------------------------------------------------------
  select count(distinct j.id), sum(l.credit - l.debit) filter (where a.code ~ '^4[01]'), sum(l.debit - l.credit) filter (where a.code ~ '^472') into v_n, v_suma, v_x
    from public.conta_respaldo_nfn1xc_compras b join public.journal_entry j on j.id = b.entry_id and j.status = 'validado'
    join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id;
  if v_n <> 64 or v_suma <> 53150.83 or v_x <> 8253.88 then raise exception 'Frango · compras: salen % asientos, % en proveedores y % de IVA.', v_n, v_suma, v_x; end if;
  -- El gasto, cuenta a cuenta.
  select string_agg(code || ' ' || saldo, ' · ' order by code) into v_gasto from (
    select a.code, sum(l.debit - l.credit)::numeric(14,2) saldo from public.conta_respaldo_nfn1xc_compras b join public.journal_line l on l.entry_id = b.entry_id
      join public.company_account a on a.id = l.company_account_id where a.code !~ '^4' group by a.code) x;
  if v_gasto <> '26000000 -700.51 · 60000000 11672.64 · 60200000 1718.87 · 62100000 -98.86 · 62200000 165.00 · 62300000 12856.43 · 62300001 3505.07 · 62300011 403.65 · 62400001 6849.77 · 62700011 3416.42 · 62800000 3849.00 · 62800003 524.23 · 62900001 684.00 · 62900002 171.24' then
    raise exception 'Frango · compras: el gasto sale en otras cuentas: %', v_gasto;
  end if;
  select count(distinct v.entry_id), sum(v.deductible_amount) into v_n, v_x from public.conta_respaldo_nfn1xc_compras b join public.vat_book_entry v on v.entry_id = b.entry_id and v.voided_at is null and v.book = 'received';
  if v_n <> 63 or v_x <> 8253.88 then raise exception 'Frango · compras: en el libro de recibidas hay % facturas y % de IVA.', v_n, v_x; end if;
  if exists (select 1 from public.conta_respaldo_nfn1xc_compras b join public.journal_entry j on j.id = b.entry_id join public.supplier_invoice i on i.id = b.invoice_id
              where j.entry_date <> greatest(i.invoice_date, date '2026-10-01') or i.status <> 'aprobada' or i.journal_entry_id is distinct from j.id) then
    raise exception 'Frango · compras: hay un asiento con otra fecha, o una factura sin aprobar o sin su asiento.';
  end if;
  select coalesce(sum(l.credit), 0) into v_x from public.conta_respaldo_nfn1xc_compras b join public.journal_line l on l.entry_id = b.entry_id where l.withholding_model = '111' and l.withholding_base = 800.00;
  if v_x <> 120.00 then raise exception 'Frango · compras: la retención del 111 es % y no 120,00.', v_x; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_x from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado'
    join public.company_account a on a.id = l.company_account_id where l.company_id = v_e and a.code = '26000000';
  if v_x <> 0 then raise exception 'Frango · compras: la fianza queda en %.', v_x; end if;
  select count(distinct j.id) || ' · ' || sum(l.debit) into v_despues from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = v_e and j.status = 'validado' and j.entry_date < date '2026-10-01';
  if v_despues <> v_antes then raise exception 'Frango · compras: lo de antes del 01/10 ha cambiado: % y era %.', v_despues, v_antes; end if;
  raise notice 'Frango · compras: 64 contabilizadas (53.150,83; IVA 8.253,88), 9 que ya estaban y el gasto de 2 recibos a su proveedor.';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
