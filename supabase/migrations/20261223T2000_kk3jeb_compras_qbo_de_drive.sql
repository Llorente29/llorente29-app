-- supabase/migrations/20261223T2000_kk3jeb_compras_qbo_de_drive.sql
--
-- QBO · LOS DOCUMENTOS DE LA CARPETA DE GASTOS (23/12). Solo la empresa de QBO (58e574ec-…). Ni nombres ni NIF aquí (T11): se leen de la base.
-- Julio, 23/12 8:21 (tarjeta «¿Contabilizo las 23 compras de QBO que faltan en Cegid (3.600,83 €)?»): «Sí, y descarta los 31 que sobran».
--
-- Qué hace, de los 89 documentos «Por revisar»:
--   1 · Corrige la lectura de siete, vista en su papel:
--       · seis de transporte: el proveedor es quien presta el servicio, no la plataforma que emite en su nombre. El papel se leyó con el proveedor
--         en el sitio del cliente; aquí se cambian de sitio y la factura va a la ficha de su proveedor.
--       · una que dice «rectificativa» y trae sus importes en positivo se leyó en negativo: +1.035,77 €, no −1.035,77 €.
--   2 · Pone a los proveedores de las 23 lo que les falta: su subcuenta (la crea _conta_proveedor_solo, como en la pantalla) y su cuenta de gasto.
--   3 · Contabiliza las 23 con _conta_factura_apuntar, la misma función de «Apuntar solo lo que Sumied tiene seguro», con todas sus guardas (NIF,
--       número repetido, ya contabilizada, líneas de IVA al céntimo). El interruptor de la empresa se enciende y se quita dentro de esta
--       transacción: nadie más lo ve encendido, y QBO queda como estaba. Salen solas a ERP10 después.
--   4 · Descarta 31, como «No es una factura» (conta_factura_descartar): 15 que ya están en Cegid y 16 recibos o justificantes. Se recuperan en su ficha.
--
-- PARA, sin tocar nada, si algo no es lo medido el 23/12: el estado o el importe de cualquiera de las 54, una de las 23 que ya esté en Cegid o en
-- Sumied, una de las 15 que no lo esté, o si los 23 asientos no suman 3.600,83 € en sus proveedores.
--
-- autorizo: 20261223T2000_kk3jeb_compras_qbo_de_drive.sql (el sí de Julio, 23/12 8:21, para las 23 y las 31).
-- destruye: update en supplier_invoice y supplier_invoice_tax, y delete en company_purchase_setting (la fila que esta misma pone).
-- Por eso pide autorizo. Con su respaldo (conta_respaldo_kk3jeb_drive). Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261223T2000_kk3jeb_compras_qbo_de_drive.down.sql

create table if not exists public.conta_respaldo_kk3jeb_drive (
  invoice_id uuid primary key,
  que        text not null check (que in ('contabilizada', 'descartada')),
  antes      jsonb not null,
  lineas     jsonb,
  proveedor  jsonb,
  entry_id   uuid,
  at         timestamptz not null default now()
);
comment on table public.conta_respaldo_kk3jeb_drive is
  'QBO · los documentos de la carpeta de gastos (23/12): cada factura como estaba antes de la 20261223T2000, y el asiento que le hizo. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_kk3jeb_drive enable row level security;
revoke all on public.conta_respaldo_kk3jeb_drive from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

do $$
declare
  v_e     constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_quien constant text := 'Claude (aprobado por Julio, 23/12)';
  v_c public.company; r record; v_n int; v_suma numeric; v_r jsonb; v_s uuid; v_iva numeric;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'QBO · compras de Drive: aquí no está la empresa de QBO: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_kk3jeb_drive) then raise exception 'QBO · compras de Drive: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;

  -- Las 23. «cuenta» es la de gasto que se pone en la ficha si no tiene. «arregla»: qué lectura se corrige.
  create temp table _kk_si on commit drop as
  select * from (values
    ('e4d262df-2ccf-4422-90ad-d491cc0cb82a'::uuid,  327.99, '62900017', null),
    ('340df13a-0846-4974-88e5-3b2c5d235d5b'::uuid,  327.99, '62900017', null),
    ('02df535f-ac05-415f-b2da-a4d9700bec74'::uuid,   24.98, '62900015', null),
    ('b92b5d31-444a-46ce-8be1-b1f578048e8b'::uuid,   19.58, '62900015', null),
    ('8cbc0873-602a-454a-9afd-6c6f4ff788dd'::uuid,   16.98, '62900015', null),
    ('979fce95-7146-4cbe-b36b-62a091d301c8'::uuid,   26.71, '62900015', null),
    ('db803c3f-e821-45da-bcf2-06481b951ea2'::uuid,   21.98, '62900015', null),
    ('cf229c36-baab-4035-bf9b-3171cec7f092'::uuid,   14.24, '62900015', null),
    ('3ea28f98-5501-4359-b481-0ee30a984469'::uuid,   49.63, '62900008', null),
    ('0e310e8b-cfda-47a9-8a97-545d4ddf7311'::uuid,  300.00, '62900003', null),
    ('b7ba1f92-735e-47c5-be2b-7fe51d2e0316'::uuid,   76.28, '62900004', null),
    ('bf33a023-256d-4948-9753-57d9a42fe173'::uuid,  937.75, '62900002', null),
    ('6318db57-5bd6-4372-ac9c-dbe8c9a8e7c9'::uuid,   89.85, '62900016', null),
    ('f154cd24-3723-4012-950c-ef51f10967ce'::uuid,   15.75, '62900008', null),
    ('636d1c7c-65a4-4998-a5d3-5fdd9a61f8b1'::uuid,  152.79, '62900002', 'misma_subcuenta'),
    ('9642a063-f0ed-4f4a-8482-9cefba46b878'::uuid,   36.30, '62300001', null),
    ('410a016d-3023-4874-b566-5c8eec59907d'::uuid,   20.04, '62900015', 'proveedor'),
    ('58104269-baaf-472d-b467-058fd73d26e1'::uuid,   27.29, '62900015', 'proveedor'),
    ('39586306-a5a2-4cd5-91e3-dfa74df6185d'::uuid,   30.97, '62900015', 'proveedor'),
    ('6c521bfa-9ad5-4393-aff4-e4337495c543'::uuid,   22.99, '62900015', 'proveedor'),
    ('d7245011-123b-49fd-b384-c134ac6e6dab'::uuid,   14.99, '62900015', 'proveedor'),
    ('17df65ab-3d76-4da6-8c53-df8aa3bad298'::uuid,    9.98, '62900015', 'proveedor'),
    ('03e38b28-2ef5-4398-bcae-92b3d06c7878'::uuid, 1035.77, '62900002', 'signo')
  ) t(id, total, cuenta, arregla);

  -- Las 31 que sobran: 15 ya en Cegid (con el asiento que dice conta_recibida_repetida) y 16 recibos o justificantes.
  create temp table _kk_no on commit drop as
  select * from (values
    ('b9945171-a928-4447-8a03-93286b918854'::uuid, 12.65, true), ('db3ea45d-109e-4228-ae62-56ecc622c174'::uuid, 314.60, true),
    ('b72a5b39-ed6e-4f0f-b596-ec6da104b940'::uuid, 39.85, true), ('34e0f624-5f8c-4306-9030-df1f7004d5d8'::uuid, 937.75, true),
    ('67138836-7474-4fec-856d-aae8247aece8'::uuid, 0.15, true),  ('09c273f3-3a40-49f4-983a-539fb1b94ca1'::uuid, 152.79, true),
    ('1d860dbc-295b-4732-a563-9b289eb98e2a'::uuid, 20.99, true), ('9480ab27-9759-4f5f-9ae8-bb0bc6051165'::uuid, 30.09, true),
    ('5b53a128-6079-4d83-b73c-7f294a409c6b'::uuid, 30.98, true), ('467c2e29-4559-4cfe-86ae-e14890de4618'::uuid, 16.43, true),
    ('0bca348a-a812-4734-8130-3403129a1873'::uuid, 76.28, true), ('27d5c6f8-d0d8-47d1-9304-5ec17fc9f5ac'::uuid, 41.80, true),
    ('50b0f17b-43c2-4342-a834-fb9af08be2f5'::uuid, 60.00, true), ('dffb3ed4-f856-4e9a-bbb7-57f00e9e8d26'::uuid, 19.98, true),
    ('1241dc8b-2b58-46ba-b1f9-4fa4a943f9d1'::uuid, 20.95, true),
    ('ab4be34f-4433-4bd1-b3de-f76497b53b60'::uuid, 223.16, false), ('fb80cbac-33b8-4fd5-b566-e802dbc46591'::uuid, 167.37, false),
    ('3c0ab708-4ff6-4a3a-a004-5981d3d60d5b'::uuid, 608.54, false), ('4d97f80c-0dac-43bd-8ada-e48535d9ccc1'::uuid, 607.35, false),
    ('7287c53b-afd3-41f2-a770-822156c12d33'::uuid, 1303.42, false), ('d63be5a2-c524-4af9-acf9-d14e09aef33e'::uuid, 800.00, false),
    ('14c67fd7-f34b-40f4-80b1-ac2e6dae3b58'::uuid, 29.22, false), ('fbb957dd-7cdf-4384-a542-210e90252a12'::uuid, 255.00, false),
    ('a560ba82-7b89-4d60-bffe-d93dc7bdb6a5'::uuid, 36.30, false), ('2527ed8a-b525-4812-8bc4-7bc4dd9cbe02'::uuid, 713.90, false),
    ('0e2f2288-a9ac-48a8-ab83-14cb333ed21d'::uuid, 1000.00, false), ('b7fdb900-f34d-4275-8db8-bb0ca257056e'::uuid, -1000.00, false),
    ('b1edd472-8fef-4007-9285-0675ffad7939'::uuid, -1000.00, false), ('b0db9520-9963-48bb-9572-7709af57cdb1'::uuid, 400.00, false),
    ('c654b859-c7a7-4767-84de-6bec6e5cb705'::uuid, 1000.00, false), ('3bd32c0a-3d74-466b-ae60-6a6df878cc34'::uuid, null::numeric, false)
  ) t(id, total, en_cegid);

  -- LA GUARDA: lo medido el 23/12. ---------------------------------------------------------------------------------------
  perform 1 from public.supplier_invoice i where i.id in (select id from _kk_si union all select id from _kk_no) order by i.id for update;
  select count(*), sum(k.total) into v_n, v_suma from _kk_si k join public.supplier_invoice i on i.id = k.id
   where i.company_id = v_e and i.status = 'en_revision' and i.withholding_rate_id is null and (i.corrects_invoice_id is null or k.arregla is not distinct from 'signo')
     and i.grand_total = case when k.arregla is not distinct from 'signo' then -k.total else k.total end;
  if v_n <> 23 or v_suma <> 3600.83 then raise exception 'QBO · compras de Drive: de las 23 están como el 23/12 % (%).', v_n, v_suma; end if;
  select count(*) into v_n from _kk_no k join public.supplier_invoice i on i.id = k.id
   where i.company_id = v_e and i.status = 'en_revision' and i.grand_total is not distinct from k.total;
  if v_n <> 31 then raise exception 'QBO · compras de Drive: de las 31 que sobran están como el 23/12 %.', v_n; end if;
  -- La regla de oro (Julio, 22/12): ninguna de las 23 está ya en Cegid ni en Sumied. Y las 15, sí.
  select count(*) into v_n from _kk_si k where public.conta_recibida_repetida(k.id) is not null;
  if v_n <> 0 then raise exception 'QBO · compras de Drive: % de las 23 ya están en Cegid o en Sumied.', v_n; end if;
  select count(*) into v_n from _kk_no k where k.en_cegid and public.conta_recibida_repetida(k.id) ->> 'tipo' = 'asiento';
  if v_n <> 15 then raise exception 'QBO · compras de Drive: de las 15 que ya estaban en Cegid, están %.', v_n; end if;
  if exists (select 1 from public.company_purchase_setting where company_id = v_e) then
    raise exception 'QBO · compras de Drive: la empresa ya tiene sus ajustes de compras. No se tocan.';
  end if;

  insert into public.conta_respaldo_kk3jeb_drive (invoice_id, que, antes, lineas)
  select i.id, case when k.id is not null then 'contabilizada' else 'descartada' end, to_jsonb(i),
         (select jsonb_agg(to_jsonb(t)) from public.supplier_invoice_tax t where t.supplier_invoice_id = i.id)
    from public.supplier_invoice i left join _kk_si k on k.id = i.id
   where i.id in (select id from _kk_si union all select id from _kk_no);

  -- 1 · LAS LECTURAS -----------------------------------------------------------------------------------------------------
  -- El proveedor estaba en el sitio del cliente. Solo si el proveedor leído es la plataforma y el cliente leído no es QBO.
  update public.supplier_invoice i
     set supplier_id = null, issuer_name = null, issuer_tax_id = null, issuer_address = null, updated_at = now(),
         vat_non_deductible = false, vat_non_deductible_reason = null,   -- se puso porque el cliente leído no era QBO
         reading = jsonb_set(jsonb_set(i.reading, '{factura,proveedor}', jsonb_build_object('nif', i.reading #>> '{factura,destinatario,nif}',
                     'nombre', i.reading #>> '{factura,destinatario,nombre}', 'web', null, 'email', null, 'telefono', null, 'direccion', null)),
                   '{factura,destinatario}', jsonb_build_object('nif', v_c.tax_id, 'nombre', v_c.legal_name))
    from _kk_si k
   where k.id = i.id and k.arregla = 'proveedor' and public._conta_nif_clave(i.reading #>> '{factura,proveedor,nif}') = 'NL852071589B01'
     and public._conta_nif_clave(i.reading #>> '{factura,destinatario,nif}') is not null
     and public._conta_nif_clave(i.reading #>> '{factura,destinatario,nif}') <> public._conta_nif_clave(v_c.tax_id);
  get diagnostics v_n = row_count;
  if v_n <> 6 then raise exception 'QBO · compras de Drive: de las 6 con el proveedor cambiado de sitio salen %.', v_n; end if;

  -- La que se leyó en negativo. Como abono se ligó sola a otra del proveedor; en positivo es una factura más, y la otra la anula su propio abono.
  update public.supplier_invoice_tax t set base = abs(t.base), vat_amount = abs(t.vat_amount)
    from _kk_si k where k.id = t.supplier_invoice_id and k.arregla = 'signo';
  update public.supplier_invoice i
     set doc_kind = 'invoice', corrects_invoice_id = null, tax_base_total = abs(i.tax_base_total), tax_total = abs(i.tax_total), grand_total = abs(i.grand_total), updated_at = now(),
         reading = i.reading || jsonb_build_object('factura', (i.reading -> 'factura') || jsonb_build_object('clase', 'completa',
           'base', abs((i.reading #>> '{factura,base}')::numeric), 'cuota', abs((i.reading #>> '{factura,cuota}')::numeric), 'total', abs((i.reading #>> '{factura,total}')::numeric),
           'tipos', (select jsonb_agg(x || jsonb_build_object('base', abs((x ->> 'base')::numeric), 'cuota', abs((x ->> 'cuota')::numeric))) from jsonb_array_elements(i.reading #> '{factura,tipos}') x)))
    from _kk_si k where k.id = i.id and k.arregla = 'signo';

  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text)
  select i.account_id, i.company_id, i.inbox_id, i.id, 'folvy', v_quien, 'corregida',
         case k.arregla when 'signo' then 'La factura es en positivo: se había leído en negativo.' else 'El proveedor es quien presta el servicio, no quien emite la factura en su nombre.' end
    from _kk_si k join public.supplier_invoice i on i.id = k.id where k.arregla in ('signo', 'proveedor');

  -- 2 · LOS PROVEEDORES --------------------------------------------------------------------------------------------------
  for r in select k.*, i.supplier_id, i.account_id from _kk_si k join public.supplier_invoice i on i.id = k.id order by i.invoice_date, i.id loop
    v_s := r.supplier_id;
    if r.arregla is not distinct from 'misma_subcuenta' then
      -- Es el proveedor que ERP10 lleva en la 40000241 con otro nombre: la misma subcuenta, no otra.
      insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
      select r.account_id, v_e, a.id, 'supplier', v_s::text, 'principal', 'manual' from public.company_account a where a.company_id = v_e and a.code = '40000241'
      on conflict (company_id, entity, entity_id, role) do nothing;
    end if;
    if v_s is null or not exists (select 1 from public.company_account_link l where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = v_s::text and l.role = 'principal') then
      update public.supplier_invoice set supplier_id = null where id = r.id and supplier_id is not null;
      v_r := public._conta_proveedor_solo(r.id, 'al_aplicar');
      select supplier_id into v_s from public.supplier_invoice where id = r.id;
      if v_s is null or (r.supplier_id is not null and v_s <> r.supplier_id) then
        raise exception 'QBO · compras de Drive: el proveedor de % no ha salido como estaba (%).', r.id, v_r ->> 'motivo';
      end if;
    end if;
    insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
    select r.account_id, v_e, a.id, 'supplier', v_s::text, 'gasto', 'manual' from public.company_account a where a.company_id = v_e and a.code = r.cuenta
    on conflict (company_id, entity, entity_id, role) do nothing;
  end loop;
  -- Dos salieron «en duda» solo porque el proveedor era nuevo al leerlas: todas sus comprobaciones están bien.
  update public.supplier_invoice i set reading_confidence = 'seguro', updated_at = now()
    from _kk_si k where k.id = i.id and i.reading_confidence = 'duda'
     and not exists (select 1 from jsonb_array_elements(coalesce(i.reading -> 'comprobaciones', '[]'::jsonb)) c where not coalesce((c ->> 'ok')::boolean, true));
  -- Otra vez la regla de oro, ya con su proveedor y su importe corregidos.
  select count(*) into v_n from _kk_si k where public.conta_recibida_repetida(k.id) is not null;
  if v_n <> 0 then raise exception 'QBO · compras de Drive: con la lectura corregida, % ya están en Cegid o en Sumied.', v_n; end if;

  -- 3 · LAS 23 -----------------------------------------------------------------------------------------------------------
  insert into public.company_purchase_setting (company_id, account_id, receives_goods, post_safe_invoices, updated_by_name) values (v_e, v_c.account_id, false, true, v_quien);
  for r in select k.id from _kk_si k join public.supplier_invoice i on i.id = k.id order by i.invoice_date, i.id loop
    v_r := public._conta_factura_apuntar(r.id);
    if not coalesce((v_r ->> 'apuntada')::boolean, false) then raise exception 'QBO · compras de Drive: % no se apunta: %', r.id, v_r ->> 'motivo'; end if;
    update public.conta_respaldo_kk3jeb_drive set entry_id = (v_r ->> 'asiento')::uuid where invoice_id = r.id;
  end loop;
  delete from public.company_purchase_setting where company_id = v_e and updated_by_name = v_quien;
  update public.supplier_invoice i set approved_by_name = v_quien from _kk_si k where k.id = i.id;

  -- Lo que ha salido.
  select count(distinct j.id), sum(l.credit - l.debit) into v_n, v_suma from public.conta_respaldo_kk3jeb_drive b join public.journal_entry j on j.id = b.entry_id and j.status = 'validado'
    join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id where b.que = 'contabilizada' and a.code ~ '^4[01]';
  if v_n <> 23 or v_suma <> 3600.83 then raise exception 'QBO · compras de Drive: los asientos son % y suman %.', v_n, v_suma; end if;
  select coalesce(sum(l.debit - l.credit), 0) into v_iva from public.conta_respaldo_kk3jeb_drive b join public.journal_line l on l.entry_id = b.entry_id
    join public.company_account a on a.id = l.company_account_id where a.code ~ '^472';
  if v_iva <> 518.19 then raise exception 'QBO · compras de Drive: el IVA que se deduce es % y no 518,19.', v_iva; end if;
  if exists (select 1 from public.conta_respaldo_kk3jeb_drive b join public.journal_entry j on j.id = b.entry_id where j.entry_date < date '2026-11-01') then
    raise exception 'QBO · compras de Drive: hay un asiento anterior al 01/11/2026.';
  end if;

  -- 4 · LAS 31 -----------------------------------------------------------------------------------------------------------
  update public.supplier_invoice i
     set status_before_discard = i.status, status = 'descartada', discarded_at = now(), discarded_by_name = v_quien, updated_at = now(),
         discard_reason = case when k.en_cegid then 'Ya está en Cegid: el asiento ' || (public.conta_recibida_repetida(i.id) ->> 'asiento') else 'Es un recibo o un justificante, no una factura de compra' end
    from _kk_no k where k.id = i.id;
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  select i.account_id, i.company_id, i.inbox_id, i.id, 'folvy', v_quien, 'descartada', 'No es una factura: ' || i.discard_reason || '.', jsonb_build_object('antes', i.status_before_discard)
    from _kk_no k join public.supplier_invoice i on i.id = k.id;
  select count(*) into v_n from _kk_no k join public.supplier_invoice i on i.id = k.id where i.status = 'descartada';
  if v_n <> 31 then raise exception 'QBO · compras de Drive: descartadas %.', v_n; end if;
  raise notice 'QBO · compras de Drive: 23 contabilizadas (3.600,83; IVA que se deduce, %) y 31 descartadas.', v_iva;
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
