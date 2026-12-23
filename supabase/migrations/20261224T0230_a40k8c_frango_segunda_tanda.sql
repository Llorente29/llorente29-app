-- supabase/migrations/20261224T0230_a40k8c_frango_segunda_tanda.sql
--
-- FRANGO (1557) · SEGUNDA TANDA DE LAS FACTURAS DE 2026 (23/12). Solo esa empresa (bd73d3ae-…). Ni nombres de personas ni NIF aquí (T11).
-- Julio, 23/12 16:22: «toca empezar a hacer TODO FRANGO, ha de ser una contabilidad perfecta y sin fisuras, lo que afecte a impuesto solo se
-- puede contabilizar con fechas del 4T lo que no afecte a impuesto si podemos ajustar sus fechas reales». Son los puntos R13, T4, I2 e I3 de su
-- lista, las de Reino Unido, una reparación y las de los vales de comida. 29 asientos:
--   1 · RENTING, 7 (2.573,55 €): su cuota estaba en gastos excepcionales (67800000) y va a arrendamientos (62100000). Sin IVA: en su fecha real.
--   2 · REPETIDAS, 4 (3.007,86 €; IVA 111,11 €): cuatro compras apuntadas dos veces en Cegid. Se anula la segunda, el 01/10/2026. Una no lleva IVA:
--       a la segunda copia le faltaban sus dos líneas de inversión del sujeto pasivo, y la primera, que es la que queda, las tiene.
--   3 · VENTAS PUESTAS COMO COMPRA, 2 (104,04 €; IVA 18,06 €): facturas que EMITE Frango a la plataforma. Se anula la compra, el 01/10/2026.
--   4 · VENTAS A LA PLATAFORMA, 7 (520,88 €; IVA 90,41 €): esas dos, el 01/10/2026, y cinco del 4T en su fecha. Al libro de emitidas y a la cuenta
--       de la plataforma (43000003), donde Sumied lleva todo lo suyo del 4T y donde se casará su cobro semanal, que llega neto. Sus papeles
--       salen de «Por revisar» como «no es una compra», para que nadie las apruebe como gasto.
--   5 · REINO UNIDO, 6 (579,05 €): inversión del sujeto pasivo, 121,61 € de IVA que se declaran y se deducen. Dos de septiembre, el 01/10/2026.
--       Su ficha decía España y mercaderías: pasa a Reino Unido y a otros servicios, la cuenta que usan sus facturas en Cegid.
--       La ficha la comparten otras dos empresas de la cuenta, con cinco facturas sin aprobar: también para ellas es de Reino Unido. Su cuenta, no.
--   6 · REPARACIÓN, 1 (205,70 €; IVA 35,70 €), el 29/10/2026: Sumied la leyó con las partes cambiadas, como si la emitiera Frango. Julio, 23/12 19:31:
--       «El técnico: es una compra». Va a la ficha que ese técnico ya tiene en la cuenta, con subcuenta nueva en Frango: la 41000036, la primera por
--       detrás de las que hay en Sumied y en Cegid (los huecos de en medio pueden ser de otro en Cegid).
--   7 · COMISIÓN DE LOS VALES, 2 (88,25 €; IVA 15,32 €), en su fecha del 4T. El papel resta la comisión de los vales que paga, sale en negativo, y Sumied
--       las leyó como abonos. Julio, 23/12 20:19: «Sí, es un gasto en las dos». Se corrige el signo de la factura y se apunta solo la comisión, en la
--       cuenta de su ficha, como la de noviembre. Los vales (300,27 y 208,80 €) no se apuntan aquí: van con los cobros.
--
-- LA SALIDA A CEGID, PARADA. Julio, 23/12 21:21: «se puede trabajar en frango sumied y cuando este la copia de erp10 ya se actualiza este». En la misma
-- transacción se apaga la salida a ERP10 de esta empresa, y solo de esta: lo que se apunta se queda validado y esperando. Antes de acabar se
-- comprueba con la cola de verdad: apagada no saca nada; encendida sacaría los 29, una vez cada uno, y nada de lo que ya entró. Se vuelve a
-- encender en Ajustes › Salida a ERP10, con el mismo código y la misma fecha, cuando la copia esté hecha.
--
-- PARA, sin tocar nada, si algo no es lo medido el 23/12: un asiento original con otras cuentas o importes, una factura con otro estado o importe,
-- una que ya esté en Cegid o en Sumied, o si los 29 no suman lo de arriba, cuenta a cuenta.
--
-- autorizo: 20261224T0230_a40k8c_frango_segunda_tanda.sql (el encargo de Julio, 23/12 16:22).
-- destruye: update en supplier_invoice, supplier_invoice_tax, supplier, company_account_link y conta_erp10_salida_empresa. Por eso pide autorizo. Con su respaldo (conta_respaldo_a40k8c_frango).
-- Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra. Uno mal puesto se anula con otro. La salida sí se vuelve a encender.

create table if not exists public.conta_respaldo_a40k8c_frango (
  clave       text primary key,
  que         text not null check (que in ('renting', 'repetida', 'compra_era_venta', 'venta', 'reino_unido', 'reparacion', 'comision', 'ficha', 'salida')),
  original_id uuid,           -- el asiento que corrige
  invoice_id  uuid,
  antes       jsonb,          -- la factura, la ficha, el enlace o la salida a ERP10, como estaban
  entry_id    uuid,           -- el asiento nuevo
  at          timestamptz not null default now()
);
comment on table public.conta_respaldo_a40k8c_frango is
  'Frango · segunda tanda de facturas (20261224T0230): de cada movimiento, el asiento que corrige, cómo estaban su factura y su ficha, y el asiento nuevo. Se puede borrar cuando el 4T de 2026 esté presentado.';
alter table public.conta_respaldo_a40k8c_frango enable row level security;
revoke all on public.conta_respaldo_a40k8c_frango from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e     constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_local constant uuid := '3289d173-e15c-4047-a6be-f2bf9d951ee8';   -- su único local
  v_quien constant text := 'Claude (encargo de Julio, 23/12)';
  v_ficha constant uuid := '867c490c-86b5-4291-9e64-5c2a9f7649ba';   -- la ficha buena del proveedor de Reino Unido
  v_doble constant uuid := 'd06f0c9c-34dd-495e-8d9f-1a554ff47bf4';   -- la repetida, sin NIF
  v_repara constant uuid := 'c8c81124-7848-4f96-adb5-7c7cca0b235f';  -- la ficha del técnico de la reparación
  v_vales constant uuid := 'bc06babd-b006-4c5e-b7cb-29178646d86b';   -- la ficha de los vales de comida
  v_41    constant text := '41000036';                               -- su subcuenta en Frango, nueva
  v_21    constant uuid := '36887d70-bcc4-4590-94ea-331213f90da3';
  v_4     constant uuid := '5e2ab5fe-d803-4c51-9924-e8c95b21911d';
  v_isp   constant uuid := 'a3f86362-83c8-4fc5-b50b-351d0a1adf13';   -- inversión del sujeto pasivo, 21 %
  v_c public.company; r record; v_n int; v_r jsonb; v_entry uuid; v_lineas jsonb; v_l jsonb;
  v_debe0 numeric; v_debe1 numeric; v_n0 int; v_n1 int; v_txt text; v_series int; v_fecha date; v_concepto text; v_porque text; v_doc text; v_party uuid; v_fuera int;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · segunda tanda: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_a40k8c_frango) then raise exception 'Frango · segunda tanda: el respaldo ya tiene filas (¿ya aplicada?). No se toca nada.'; end if;

  -- Como proceso del servidor: validar una recibida pregunta de quién es (conta_de_quien_es), y sin sesión solo contesta a ese.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LA SALIDA A CEGID se para antes que nada. Con algo a medio salir o esperando, no: primero que acabe.
  perform 1 from public.conta_erp10_salida_empresa z where z.company_id = v_e and z.encendida and z.codigo_erp10 = '1557' and z.desde = date '2026-01-01' for update;
  if not found then raise exception 'Frango · segunda tanda: la salida a ERP10 no está como el 23/12 (encendida, 1557, desde el 01/01/2026).'; end if;
  if exists (select 1 from public.conta_erp10_envio v where v.company_id = v_e and v.estado in ('enviando', 'duda'))
     or exists (select 1 from public.conta_erp10_cola(50) q where q.company_id = v_e) then
    raise exception 'Frango · segunda tanda: hay algo saliendo o esperando para salir a ERP10. No se para a medias.';
  end if;
  insert into public.conta_respaldo_a40k8c_frango (clave, que, antes) select 'salida', 'salida', to_jsonb(z) from public.conta_erp10_salida_empresa z where z.company_id = v_e;
  update public.conta_erp10_salida_empresa set encendida = false, cambiado_en = now(), cambiado_por_nombre = v_quien where company_id = v_e;

  -- LO QUE SE CORRIGE: el asiento original, con su número en Cegid, sus cuentas y sus importes. `queda` es la copia buena de una repetida.
  create temp table _a40_orig on commit drop as
  select * from (values
    ('renting-01', 'renting', '85bbb011-d137-42bc-9c75-5c32ee08de73'::uuid, '2/1',   date '2026-01-01', '67800000', 367.65, '47200021', 77.21, '40000135', null::uuid, null::uuid, null::text),
    ('renting-03', 'renting', 'e3a420b6-38da-4c97-8997-2cd5db7d5e7f', '2/232', '2026-03-01', '67800000', 367.65, '47200021', 77.21, '40000135', null, null, null),
    ('renting-04', 'renting', '22393d6b-f4eb-4fa4-9db3-70816fd0f2d7', '2/100', '2026-04-01', '67800000', 367.65, '47200021', 77.21, '40000135', null, null, null),
    ('renting-05', 'renting', '2f31bf0b-fa67-4eb7-bc51-96d17a2cedef', '2/153', '2026-05-01', '67800000', 367.65, '47200021', 77.21, '40000135', null, null, null),
    ('renting-06', 'renting', '2c790556-0b45-4d45-9aa4-cfb94e0164a9', '2/189', '2026-06-01', '67800000', 367.65, '47200021', 77.21, '40000135', null, null, null),
    ('renting-07', 'renting', 'd9dc62d6-813a-4749-941c-597ec7ea527e', '2/248', '2026-07-01', '67800000', 367.65, '47200021', 77.21, '40000135', null, null, null),
    ('renting-08', 'renting', '818f0788-9a1b-4da0-985e-4640a3b2872c', '2/279', '2026-08-01', '67800000', 367.65, '47200021', 77.21, '40000135', null, null, null),
    ('repetida-1', 'repetida', 'f517235d-c7ba-4c5a-bd38-244236632236', '2/60',  '2026-02-10', '60000000', 119.00, null,        0.00, '40000091', '364271c3-36fc-4e5f-a81e-735c3fee118d', null, 'N-BE-2026-12647'),
    ('repetida-2', 'repetida', 'c27cbc42-4d53-4f9f-bc6f-65a493458403', '2/364', '2026-06-30', '60000000', 970.75, '47200004', 38.83, '40000163', 'f9391d0a-6f15-49da-8a87-7c0bf0a88a46', null, '26032285'),
    ('repetida-3', 'repetida', '3cc62859-4f72-4da4-9cc7-7fcd1c9551f0', '2/374', '2026-07-31', '60000000', 940.00, '47200004', 37.60, '40000163', 'db35a36a-f2d5-40a3-8bf2-3720e24f97fe', null, '26037461'),
    ('repetida-4', 'repetida', 'ed6ee701-cdcf-429b-b6de-d37b2191762e', '2/383', '2026-08-31', '60000000', 867.00, '47200004', 34.68, '40000163', 'b5910561-ed71-49a0-ac6c-f84b2e7be2d3', null, '26041460'),
    ('era-venta-1', 'compra_era_venta', 'd30e4293-61b4-4b85-b23b-d34ae3973681', '2/338', '2026-09-06', '62900000', 78.36, '47200021', 16.46, '41000010', null, '1cff48d5-5ca0-4467-88a6-25267e1c48df', null),
    ('era-venta-2', 'compra_era_venta', '5f93a1ac-2299-4e83-8b8e-a7b62f37cff8', '2/342', '2026-09-22', '62900000', 7.62,  '47200021', 1.60,  '41000010', null, '065ab206-e597-4453-a6ca-4ee10200fcf3', null)
  ) x(clave, que, id, cegid, fecha, gasto, base, c472, cuota, prov, queda, factura, numero);

  -- LAS FACTURAS: siete que emite Frango, seis de Reino Unido, la reparación y dos comisiones. La cuota de las seis no viene en el papel (la declara quien compra).
  create temp table _a40_fac on commit drop as
  select * from (values
    ('b34a713b-8e64-4862-8502-79bc19b9a770'::uuid, 'venta', 12.69, 2.66), ('f5a246c2-2bab-4f9c-a727-1939fa7de9cc', 'venta', 7.29, 1.53),
    ('c3c7d347-96be-4f37-9fab-76c4fc8ad7e9', 'venta', 98.70, 20.73), ('34ed3a05-58c1-4e94-bd28-e578c8ae99bb', 'venta', 157.31, 33.04),
    ('6d549cb6-bdeb-406d-9d52-1e7bcae852de', 'venta', 68.50, 14.39),
    ('1cff48d5-5ca0-4467-88a6-25267e1c48df', 'venta', 78.36, 16.46), ('065ab206-e597-4453-a6ca-4ee10200fcf3', 'venta', 7.62, 1.60),
    ('f3b25a65-7ccb-4f11-b139-43ef5f4f9e98', 'reino_unido', 153.85, 32.31), ('50127682-cd0d-46bd-89ed-22cf9320d345', 'reino_unido', 45.61, 9.58),
    ('7845d2d9-1dc8-4582-ad4c-8a700e2bb1f7', 'reino_unido', 151.31, 31.78), ('982b3c11-0d80-4eae-b394-2d7b2fd333e5', 'reino_unido', 46.74, 9.82),
    ('fd2003ad-88c0-482e-b4ac-a88afd30dcc0', 'reino_unido', 144.28, 30.30), ('1ec8dd91-4a4a-46ea-85b1-06d33f319ebe', 'reino_unido', 37.26, 7.82),
    ('762892c8-9a99-4c03-9f43-603cf3f76bf1', 'reparacion', 170.00, 35.70),
    ('5c9a32db-0c00-476c-a25a-8e39e1200271', 'comision', 35.83, 7.53), ('4c18ca0d-43f1-4cb6-a28d-56a212078ea5', 'comision', 37.10, 7.79)
  ) x(id, que, base, cuota);

  -- LA GUARDA: lo medido el 23/12. ---------------------------------------------------------------------------------------
  -- Cada original sigue validado, sin anular, con su número de Cegid, y sus apuntes son exactamente los de arriba.
  for r in select * from _a40_orig loop
    select string_agg(a.code || ' ' || (l.debit - l.credit)::numeric(14,2), ' · ' order by a.code) into v_txt
      from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
     where j.id = r.id and j.company_id = v_e and j.status = 'validado' and j.voided_at is null and j.entry_date = r.fecha
       and j.external_series || '/' || j.external_number = r.cegid;
    if v_txt is distinct from (select string_agg(c || ' ' || i::numeric(14,2), ' · ' order by c) from (values (r.gasto, r.base), (r.c472, r.cuota), (r.prov, -r.base - r.cuota)) z(c, i) where c is not null) then
      raise exception 'Frango · segunda tanda: el asiento % de Cegid no es el del 23/12: %', r.cegid, coalesce(v_txt, 'no está');
    end if;
    -- La copia que queda: misma cuenta de gasto, proveedor, importes, fecha y número de factura.
    if r.queda is not null and not exists (
      select 1 from public.journal_entry j join public.journal_entry o on o.id = r.id
       where j.id = r.queda and j.company_id = v_e and j.status = 'validado' and j.voided_at is null and j.entry_date = r.fecha
         and position(r.numero in j.concept) > 0 and position(r.numero in o.concept) > 0
         and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = r.gasto and l.debit = r.base)
         and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code = r.prov and l.credit = r.base + r.cuota)
         and exists (select 1 from public.journal_line l join public.company_account a on a.id = l.company_account_id where l.entry_id = j.id and a.code ~ '^472')) then
      raise exception 'Frango · segunda tanda: no está la copia que queda de %.', r.cegid;
    end if;
    -- Nadie la ha anulado ya con otro asiento a mano: un cargo al proveedor por su importe que no sea un pago del banco.
    if r.que <> 'renting' and exists (
      select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
       where j.company_id = v_e and j.status = 'validado' and j.voided_at is null and j.entry_date >= r.fecha and a.code = r.prov and l.debit = r.base + r.cuota
         and exists (select 1 from public.journal_line g join public.company_account b on b.id = g.company_account_id where g.entry_id = j.id and b.code = r.gasto and g.credit > 0)) then
      raise exception 'Frango · segunda tanda: el % de Cegid ya está anulado.', r.cegid;
    end if;
    -- Ni nadie ha llevado ya ese renting a arrendamientos.
    if r.que = 'renting' and exists (
      select 1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id join public.company_account a on a.id = l.company_account_id
       where j.company_id = v_e and j.status = 'validado' and j.voided_at is null and a.code = '67800000' and l.credit = r.base) then
      raise exception 'Frango · segunda tanda: el renting de % ya está corregido.', r.cegid;
    end if;
  end loop;

  -- Las dieciséis facturas. Las dos comisiones, leídas en negativo.
  perform 1 from public.supplier_invoice i where i.id in (select id from _a40_fac) order by i.id for update;
  select count(*) into v_n from _a40_fac f join public.supplier_invoice i on i.id = f.id
   where i.company_id = v_e and i.status = 'en_revision' and i.tax_base_total = case f.que when 'comision' then -f.base else f.base end and coalesce(i.withholding_amount, 0) = 0
     and coalesce(i.doc_kind, '') = case f.que when 'comision' then 'credit_note' else 'invoice' end
     and i.not_duplicate_confirmed_at is null and i.vat_operation is null and i.journal_entry_id is null and i.corrects_invoice_id is null and i.deduct_from is null
     and not coalesce(i.vat_non_deductible, false) and coalesce(i.vat_deductible_pct, 100) = 100 and nullif(trim(i.invoice_number), '') is not null
     and case when f.que in ('venta', 'reparacion') then i.supplier_id is null and i.tax_total = f.cuota and i.grand_total = f.base + f.cuota
              when f.que = 'comision' then i.supplier_id = v_vales and i.tax_total = -f.cuota and i.grand_total = case i.invoice_number when 'FP-2439037' then -256.91 when 'FP-2476546' then -163.91 end
                                           and (select count(*) = 1 and min(x.base) = -f.base and min(x.vat_amount) = -f.cuota and min(x.vat_pct) = 21 from public.supplier_invoice_tax x where x.supplier_invoice_id = i.id)
                    else i.tax_total = 0 and i.grand_total = f.base and (i.supplier_id is null or i.supplier_id in (v_ficha, v_doble)) end;
  if v_n <> 16 then raise exception 'Frango · segunda tanda: están como el 23/12 % facturas, y eran 16.', v_n; end if;
  select count(*) into v_n from _a40_fac f join public.supplier_invoice i on i.id = f.id
   where i.before_start_answer is distinct from case when f.que = 'venta' and i.invoice_date < date '2026-10-01' then 'ya_estaba' end;
  if v_n <> 0 then raise exception 'Frango · segunda tanda: % facturas tienen otra respuesta de antes de empezar.', v_n; end if;
  if (select count(distinct public._conta_numero_clave(i.invoice_number)) from _a40_fac f join public.supplier_invoice i on i.id = f.id) <> 16 then
    raise exception 'Frango · segunda tanda: hay dos facturas con el mismo número.';
  end if;

  -- La regla de oro (Julio, 22/12). Por su número, en cualquier asiento validado (menos la reparación, que es un número de tres
  -- cifras y se mira abajo por su total); y las ventas, además, por su total en clientes.
  if exists (select 1 from _a40_fac f join public.supplier_invoice i on i.id = f.id
               join public.journal_entry j on j.company_id = v_e and j.status = 'validado' and j.voided_at is null
              where f.que <> 'reparacion' and position(regexp_replace(i.invoice_number, '^.*-', '') in coalesce(j.concept, '') || ' ' || coalesce(j.document_ref, '')) > 0) then
    raise exception 'Frango · segunda tanda: una de las facturas ya está apuntada por su número.';
  end if;
  if exists (select 1 from _a40_fac f join public.supplier_invoice i on i.id = f.id
               join public.journal_line l on l.company_id = v_e and l.debit = f.base + f.cuota
               join public.company_account a on a.id = l.company_account_id and a.code ~ '^43'
               join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.voided_at is null and j.entry_date between i.invoice_date - 30 and i.invoice_date + 60
              where f.que = 'venta') then
    raise exception 'Frango · segunda tanda: una de las ventas ya está en clientes por su total.';
  end if;
  -- Ni como compra, salvo las dos que se anulan aquí.
  if exists (select 1 from _a40_fac f join public.supplier_invoice i on i.id = f.id
               join public.journal_line l on l.company_id = v_e and l.credit = f.base + f.cuota
               join public.company_account a on a.id = l.company_account_id and a.code = '41000010'
               join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.voided_at is null and j.entry_date between i.invoice_date - 30 and i.invoice_date + 60
              where f.que = 'venta' and j.id not in (select o.id from _a40_orig o where o.que = 'compra_era_venta')) then
    raise exception 'Frango · segunda tanda: una de las ventas está además como compra.';
  end if;
  if exists (select 1 from _a40_fac f where f.que in ('reino_unido', 'reparacion', 'comision') and public.conta_recibida_repetida(f.id) is not null) then
    raise exception 'Frango · segunda tanda: una de las de Reino Unido, la reparación o una comisión ya está en Cegid o en Sumied.';
  end if;
  if exists (select 1 from public.journal_line l join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.voided_at is null
              where l.company_id = v_e and j.entry_date >= date '2026-09-01' and 205.70 in (l.debit, l.credit)) then
    raise exception 'Frango · segunda tanda: ya hay un apunte de 205,70, como la reparación.';
  end if;
  -- Las comisiones: ni por su importe en la cuenta de los vales, y con la cuenta y el gasto de su ficha.
  if exists (select 1 from _a40_fac f join public.journal_line l on l.company_id = v_e and l.credit = f.base + f.cuota join public.journal_entry j on j.id = l.entry_id and j.status = 'validado' and j.voided_at is null
               join public.company_account a on a.id = l.company_account_id and a.code = '40000071' where f.que = 'comision' and j.entry_date >= date '2026-09-01')
     or (select string_agg(a.code, ' ' order by a.code) from public.company_account_link l join public.company_account a on a.id = l.company_account_id
          where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = v_vales::text and l.role in ('principal', 'gasto')) is distinct from '40000071 62300000' then
    raise exception 'Frango · segunda tanda: una comisión de los vales ya está, o su ficha no es la del 23/12.';
  end if;
  -- La reparación: el NIF que la lectura puso como destinatario es el de la ficha del técnico, y su subcuenta está libre.
  if not exists (select 1 from public.supplier_invoice i join public.supplier s on s.id = v_repara and s.account_id = v_c.account_id and s.country_code = 'ES' and s.vat_regime is null
                   and s.archived_at is null and public._conta_nif_clave(s.tax_id) = public._conta_nif_clave(i.reading -> 'factura' -> 'destinatario' ->> 'nif')
                  where i.id = '762892c8-9a99-4c03-9f43-603cf3f76bf1' and i.recipient_answer is null)
     or exists (select 1 from public.company_account a where a.company_id = v_e and a.code = v_41)
     or exists (select 1 from public.company_account_link l where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = v_repara::text) then
    raise exception 'Frango · segunda tanda: la ficha del técnico o su subcuenta no están como el 23/12.';
  end if;

  -- La ficha: como el 23/12, y la cuenta de otros servicios es la de sus facturas en Cegid.
  if not exists (select 1 from public.supplier s where s.id = v_ficha and s.account_id = v_c.account_id and s.country_code = 'ES' and s.tax_id_type is null and s.tax_id ~ '^GB[0-9]{9}$' and s.vat_regime is null)
     or not exists (select 1 from public.company_account_link l join public.company_account a on a.id = l.company_account_id
                     where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = v_ficha::text and l.role = 'principal' and a.code = '40000127')
     or not exists (select 1 from public.company_account_link l join public.company_account a on a.id = l.company_account_id
                     where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = v_ficha::text and l.role = 'gasto' and a.code = '60000000') then
    raise exception 'Frango · segunda tanda: la ficha del proveedor de Reino Unido no es la del 23/12.';
  end if;

  select count(distinct j.id), sum(l.debit) into v_n0, v_debe0 from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = v_e and j.status = 'validado' and j.entry_date < date '2026-10-01';

  -- EL RESPALDO ----------------------------------------------------------------------------------------------------------
  insert into public.conta_respaldo_a40k8c_frango (clave, que, original_id, invoice_id) select clave, que, id, factura from _a40_orig;
  insert into public.conta_respaldo_a40k8c_frango (clave, que, invoice_id, antes)
  select f.que || '-' || i.code, f.que, i.id, to_jsonb(i) || jsonb_build_object('lineas_iva', (select jsonb_agg(to_jsonb(x)) from public.supplier_invoice_tax x where x.supplier_invoice_id = i.id))
    from _a40_fac f join public.supplier_invoice i on i.id = f.id;
  insert into public.conta_respaldo_a40k8c_frango (clave, que, antes) select 'ficha', 'ficha', to_jsonb(s) from public.supplier s where s.id = v_ficha;
  insert into public.conta_respaldo_a40k8c_frango (clave, que, antes) select 'ficha-gasto', 'ficha', to_jsonb(l) from public.company_account_link l
   where l.company_id = v_e and l.entity = 'supplier' and l.entity_id = v_ficha::text and l.role = 'gasto';

  -- LA FICHA Y LAS FACTURAS DE REINO UNIDO -------------------------------------------------------------------------------
  update public.supplier set country_code = 'GB', tax_id_type = 'foreign', updated_at = now() where id = v_ficha;
  update public.company_account_link l set company_account_id = a.id
    from public.company_account a where a.company_id = v_e and a.code = '62900000'
     and l.company_id = v_e and l.entity = 'supplier' and l.entity_id = v_ficha::text and l.role = 'gasto';
  update public.supplier_invoice i
     set supplier_id = v_ficha, vat_operation = 'fuera_ue',
         before_start_answer = case when i.invoice_date < date '2026-10-01' then 'es_nueva' else i.before_start_answer end,
         before_start_answered_at = case when i.invoice_date < date '2026-10-01' then now() else i.before_start_answered_at end,
         before_start_answered_by_name = case when i.invoice_date < date '2026-10-01' then v_quien else i.before_start_answered_by_name end,
         updated_at = now()
    from _a40_fac f where f.id = i.id and f.que = 'reino_unido';

  -- LA REPARACIÓN: es de Frango (lo dice Julio), de la ficha del técnico, con su subcuenta y su gasto, como cuando la da de alta Sumied.
  perform public.conta_recibida_de_quien('762892c8-9a99-4c03-9f43-603cf3f76bf1', 'es_de_esta', v_quien);
  insert into public.company_account (account_id, company_id, plan, code, template_code, name, kind, source, created_by_name)
  select a.account_id, a.company_id, a.plan, v_41, '4100', 'Acreedores · ' || s.name, 'own', 'manual', v_quien
    from public.company_account a join public.supplier s on s.id = v_repara where a.company_id = v_e and a.code = '62200000';
  insert into public.company_account_link (account_id, company_id, company_account_id, entity, entity_id, role, source)
  select a.account_id, a.company_id, a.id, 'supplier', v_repara::text, case a.code when v_41 then 'principal' else 'gasto' end, 'manual'
    from public.company_account a where a.company_id = v_e and a.code in (v_41, '62200000');
  insert into public.company_account_log (account_id, company_id, que, code, detalle, despues, source, done_by_name)
  values (v_c.account_id, v_e, 'subcuenta_creada', v_41, format('Subcuenta %s, bajo la 4100 (con la factura de una reparación).', v_41),
          jsonb_build_object('code', v_41, 'entity', 'supplier', 'entity_id', v_repara), 'manual', v_quien);
  update public.supplier_invoice set supplier_id = v_repara, updated_at = now() where id = '762892c8-9a99-4c03-9f43-603cf3f76bf1';

  -- LAS COMISIONES: en positivo, y el total sin los vales. Con su línea en los cambios de la factura, como cuando se corrige en la pantalla.
  update public.supplier_invoice_tax x set base = -x.base, vat_amount = -x.vat_amount from _a40_fac f where f.id = x.supplier_invoice_id and f.que = 'comision';
  update public.supplier_invoice i set doc_kind = 'invoice', tax_base_total = f.base, tax_total = f.cuota, grand_total = f.base + f.cuota, updated_at = now()
    from _a40_fac f where f.id = i.id and f.que = 'comision';
  insert into public.supplier_invoice_change (account_id, supplier_invoice_id, by_name, what, cambios)
  select v_c.account_id, f.id, v_quien, 'guardar', jsonb_build_array(jsonb_build_object('campo', 'iva',
           'antes', jsonb_build_array(jsonb_build_object('tipo', 21, 'base', -f.base, 'cuota', -f.cuota)), 'ahora', jsonb_build_array(jsonb_build_object('tipo', 21, 'base', f.base, 'cuota', f.cuota))))
    from _a40_fac f where f.que = 'comision';

  -- LOS PAPELES DE LAS VENTAS: fuera de «Por revisar», como los deja «No es una factura» en la pantalla.
  update public.supplier_invoice i
     set status_before_discard = i.status, status = 'descartada', discarded_at = now(), discarded_by_name = v_quien,
         discard_reason = 'Es una venta: la emite la empresa y la paga la plataforma. Está apuntada en ingresos', updated_at = now()
    from _a40_fac f where f.id = i.id and f.que = 'venta';
  insert into public.document_activity (account_id, company_id, inbox_id, supplier_invoice_id, actor, actor_name, action, text, detail)
  select i.account_id, i.company_id, i.inbox_id, i.id, 'persona', v_quien, 'descartada', 'No es una factura de compra: es una venta de la empresa a la plataforma, y está apuntada en ingresos.',
         jsonb_build_object('antes', i.status_before_discard, 'propuestas_descartadas', 0)
    from _a40_fac f join public.supplier_invoice i on i.id = f.id where f.que = 'venta';

  -- LOS 29 ASIENTOS ------------------------------------------------------------------------------------------------------
  for r in
    select o.clave, o.que, o.cegid, o.fecha, o.gasto, o.base, o.c472, o.cuota, o.prov, coalesce(o.numero, i.invoice_number) numero, i.code, null::uuid factura,
           -- el tercero: el de los asientos de Sumied de ese proveedor, por su cuenta
           (select p.party_id from public.company_account_link k join public.company_account a on a.id = k.company_account_id and a.code = o.prov
              join public.party_role p on p.account_id = k.account_id and p.role = 'supplier' and p.supplier_id::text = k.entity_id
             where k.company_id = v_e and k.entity = 'supplier' and k.role = 'principal' limit 1) party, 1 orden
      from _a40_orig o left join public.supplier_invoice i on i.id = o.factura
    union all
    select f.que || '-' || i.code, f.que, null, i.invoice_date, null, f.base, null, f.cuota, null, i.invoice_number, i.code, i.id,
           case f.que when 'venta' then '18eab5b1-8eba-4dd4-915b-b05c43318da2'::uuid   -- la plataforma, el mismo tercero de la 41000010
                      else (select p.party_id from public.party_role p where p.account_id = v_c.account_id and p.role = 'supplier' and p.supplier_id = case f.que when 'reparacion' then v_repara when 'comision' then v_vales else v_ficha end limit 1) end, 2
      from _a40_fac f join public.supplier_invoice i on i.id = f.id
     order by orden, fecha, clave
  loop
    v_party := r.party; v_doc := r.numero;
    if v_party is null then raise exception 'Frango · segunda tanda: a % le falta su tercero.', r.clave; end if;
    v_l := jsonb_build_object('concepto', null, 'local_id', v_local, 'comun', false, 'marca_id', null, 'tercero_id', null, 'documento', v_doc, 'iva', null, 'retencion', null);

    if r.que = 'renting' then
      v_series := 4; v_fecha := r.fecha;
      v_concepto := format('Renting de %s: de gastos excepcionales a arrendamientos', to_char(r.fecha, 'MM/YYYY'));
      v_porque := format('Corrige el asiento %s de Cegid: la cuota del renting es un arrendamiento, no un gasto excepcional. No cambia el gasto del año ni el IVA.', r.cegid);
      v_lineas := jsonb_build_array(
        v_l || jsonb_build_object('cuenta', '62100000', 'debe', r.base, 'haber', 0),
        v_l || jsonb_build_object('cuenta', r.gasto, 'debe', 0, 'haber', r.base));
      v_party := null;   -- no mueve al proveedor

    elsif r.que in ('repetida', 'compra_era_venta') then
      v_series := 4; v_fecha := date '2026-10-01';
      if r.que = 'repetida' then
        v_concepto := format('Anula la factura %s, apuntada dos veces', r.numero);
        v_porque := format('Anula el asiento %s de Cegid (%s), copia de otro con la misma factura. Con fecha del 4T: el trimestre de la original está presentado.', r.cegid, to_char(r.fecha, 'DD/MM/YYYY'));
      else
        v_concepto := format('Anula la compra %s: era una venta', r.numero);
        v_porque := format('Anula el asiento %s de Cegid (%s): la factura la emite la empresa. La venta va en otro asiento del mismo día (%s).', r.cegid, to_char(r.fecha, 'DD/MM/YYYY'), r.code);
      end if;
      v_lineas := jsonb_build_array(
        v_l || jsonb_build_object('cuenta', r.prov, 'debe', r.base + r.cuota, 'haber', 0, 'tercero_id', v_party),
        v_l || jsonb_build_object('cuenta', r.gasto, 'debe', 0, 'haber', r.base));
      if r.c472 is not null then
        v_lineas := v_lineas || (v_l || jsonb_build_object('cuenta', r.c472, 'debe', 0, 'haber', r.cuota,
          'iva', jsonb_build_object('tipo_id', case r.c472 when '47200004' then v_4 else v_21 end, 'base', r.base, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)));
      end if;

    elsif r.que = 'venta' then
      -- La fecha del papel de las dos de septiembre va en el porqué y no en el asiento: con ella, el libro las llevaría al 3T, ya presentado.
      v_series := 1; v_fecha := greatest(r.fecha, date '2026-10-01');
      v_concepto := format('Factura emitida %s', r.numero);
      v_porque := format('Venta a la plataforma: la factura la emite la empresa. Su papel es %s, del %s.%s', r.code, to_char(r.fecha, 'DD/MM/YYYY'),
                         case when r.fecha < date '2026-10-01' then ' Entra el 01/10/2026 porque el 3T está presentado.' else '' end);
      v_lineas := jsonb_build_array(
        v_l || jsonb_build_object('cuenta', '43000003', 'debe', r.base + r.cuota, 'haber', 0, 'tercero_id', v_party),
        v_l || jsonb_build_object('cuenta', '70500000', 'debe', 0, 'haber', r.base),
        v_l || jsonb_build_object('cuenta', '47700021', 'debe', 0, 'haber', r.cuota, 'iva', jsonb_build_object('tipo_id', v_21, 'base', r.base, 'libro', 'issued', 'facturas', 1)));

    elsif r.que = 'reparacion' then
      v_series := 2; v_fecha := r.fecha;
      v_concepto := format('Factura %s · %s', (select s.name from public.supplier s where s.id = v_repara), r.numero);
      v_porque := 'Una reparación. Sumied la leyó como emitida por la empresa; Julio confirmó el 23/12 que la emite el técnico.';
      v_lineas := jsonb_build_array(
        v_l || jsonb_build_object('cuenta', '62200000', 'debe', r.base, 'haber', 0),
        v_l || jsonb_build_object('cuenta', '47200021', 'debe', r.cuota, 'haber', 0, 'iva', jsonb_build_object('tipo_id', v_21, 'base', r.base, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
        v_l || jsonb_build_object('cuenta', v_41, 'debe', 0, 'haber', r.base + r.cuota, 'tercero_id', v_party));

    elsif r.que = 'comision' then
      v_series := 2; v_fecha := r.fecha;
      v_concepto := format('Factura %s · %s', (select s.name from public.supplier s where s.id = v_vales), r.numero);
      v_porque := 'La comisión de los vales de comida. El papel sale en negativo porque la descuenta de los vales que paga: los vales van con los cobros. Julio confirmó el 23/12 que es un gasto.';
      v_lineas := jsonb_build_array(
        v_l || jsonb_build_object('cuenta', '62300000', 'debe', r.base, 'haber', 0),
        v_l || jsonb_build_object('cuenta', '47200021', 'debe', r.cuota, 'haber', 0, 'iva', jsonb_build_object('tipo_id', v_21, 'base', r.base, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
        v_l || jsonb_build_object('cuenta', '40000071', 'debe', 0, 'haber', r.base + r.cuota, 'tercero_id', v_party));

    else
      v_series := 2; v_fecha := r.fecha;   -- las dos de septiembre las lleva Sumied al primer día abierto, el 01/10
      v_concepto := format('Factura %s · %s', (select s.name from public.supplier s where s.id = v_ficha), r.numero);
      v_porque := 'Servicio de fuera de la UE: el IVA lo declara y lo deduce la empresa (inversión del sujeto pasivo).';
      v_lineas := jsonb_build_array(
        v_l || jsonb_build_object('cuenta', '62900000', 'debe', r.base, 'haber', 0),
        v_l || jsonb_build_object('cuenta', '47200021', 'debe', r.cuota, 'haber', 0, 'iva', jsonb_build_object('tipo_id', v_isp, 'base', r.base, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
        v_l || jsonb_build_object('cuenta', '47700021', 'debe', 0, 'haber', r.cuota),
        v_l || jsonb_build_object('cuenta', '40000127', 'debe', 0, 'haber', r.base, 'tercero_id', v_party));
    end if;
    if r.que in ('reino_unido', 'reparacion', 'comision') then
      update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = r.factura;
    end if;

    v_r := public._journal_entry_proponer(v_e,
      jsonb_build_object('series', v_series, 'fecha', v_fecha, 'concepto', v_concepto, 'source_type', case when r.que in ('reino_unido', 'reparacion', 'comision') then 'supplier_invoice' else 'manual' end,
        'source_id', case when r.que in ('reino_unido', 'reparacion', 'comision') then r.factura end, 'confianza', 'seguro', 'porque', v_porque,
        'razones', jsonb_build_array(jsonb_build_object('decision', 'Encargo de Julio del 23/12', 'porque', 'Comprobado por número, importe y fecha que no estaba ya hecho en Cegid ni en Sumied.')),
        'party_id', v_party, 'documento', v_doc),
      v_lineas, null, v_quien, null);
    v_entry := nullif(v_r ->> 'id', '')::uuid;
    if v_entry is null or coalesce((v_r ->> 'existente')::boolean, false) then raise exception 'Frango · segunda tanda: el asiento de % no ha salido (%).', r.clave, v_r; end if;
    begin
      perform public._journal_entry_validar(v_entry, v_quien);
    exception when others then
      raise exception 'Frango · segunda tanda: % no se valida: %', r.clave, sqlerrm;
    end;
    update public.conta_respaldo_a40k8c_frango set entry_id = v_entry where clave = r.clave;
  end loop;

  -- LO QUE HA SALIDO -----------------------------------------------------------------------------------------------------
  select string_agg(que || ' ' || n || ' ' || debe, ' · ' order by que) into v_txt from (
    select b.que, count(distinct j.id) n, sum(l.debit)::numeric(14,2) debe from public.conta_respaldo_a40k8c_frango b
      join public.journal_entry j on j.id = b.entry_id and j.status = 'validado' join public.journal_line l on l.entry_id = j.id group by b.que) x;
  if v_txt is distinct from 'comision 2 88.25 · compra_era_venta 2 104.04 · reino_unido 6 700.66 · renting 7 2573.55 · reparacion 1 205.70 · repetida 4 3007.86 · venta 7 520.88' then
    raise exception 'Frango · segunda tanda: salen otros asientos: %', v_txt;
  end if;
  select string_agg(code || ' ' || saldo, ' · ' order by code) into v_txt from (
    select a.code, sum(l.debit - l.credit)::numeric(14,2) saldo from public.conta_respaldo_a40k8c_frango b join public.journal_line l on l.entry_id = b.entry_id
      join public.company_account a on a.id = l.company_account_id group by a.code) x;
  if v_txt is distinct from '40000071 -88.25 · 40000091 119.00 · 40000127 -579.05 · 40000163 2888.86 · 41000010 104.04 · 41000036 -205.70 · 43000003 520.88 · 47200004 -111.11 · 47200021 154.57 · 47700021 -212.02 · 60000000 -2896.75 · 62100000 2573.55 · 62200000 170.00 · 62300000 72.93 · 62900000 493.07 · 67800000 -2573.55 · 70500000 -430.47' then
    raise exception 'Frango · segunda tanda: sale en otras cuentas: %', v_txt;
  end if;
  -- Las fechas: el renting en la suya; lo demás, nunca antes del 01/10.
  if exists (select 1 from public.conta_respaldo_a40k8c_frango b join public.journal_entry j on j.id = b.entry_id
               left join _a40_orig o on o.clave = b.clave left join public.supplier_invoice i on i.id = b.invoice_id
              where j.entry_date <> case b.que when 'renting' then o.fecha when 'venta' then greatest(i.invoice_date, date '2026-10-01') when 'reino_unido' then greatest(i.invoice_date, date '2026-10-01') when 'reparacion' then date '2026-10-29' when 'comision' then i.invoice_date else date '2026-10-01' end) then
    raise exception 'Frango · segunda tanda: hay un asiento con otra fecha.';
  end if;
  -- Los libros de IVA: 7 emitidas, 6 de fuera de la UE, la reparación, 2 comisiones y 5 anulaciones; ninguna cae antes del 01/10.
  select string_agg(que || ' ' || book || ' ' || n || ' ' || base || ' ' || cuota || ' ' || ded, ' · ' order by que) into v_txt from (
    select b.que, v.book, count(*) n, sum(v.tax_base)::numeric(14,2) base, sum(v.tax_amount)::numeric(14,2) cuota, coalesce(sum(v.deductible_amount), 0)::numeric(14,2) ded
      from public.conta_respaldo_a40k8c_frango b join public.vat_book_entry v on v.entry_id = b.entry_id and v.voided_at is null group by b.que, v.book) x;
  if v_txt is distinct from 'comision received 2 72.93 15.32 15.32 · compra_era_venta received 2 -85.98 -18.06 -18.06 · reino_unido received 6 579.05 121.61 121.61 · reparacion received 1 170.00 35.70 35.70 · repetida received 3 -2777.75 -111.11 -111.11 · venta issued 7 430.47 90.41 0.00' then
    raise exception 'Frango · segunda tanda: en los libros de IVA sale otra cosa: %', v_txt;
  end if;
  if exists (select 1 from public.conta_respaldo_a40k8c_frango b join public.vat_book_entry v on v.entry_id = b.entry_id and v.voided_at is null
              where (case v.book when 'issued' then coalesce(v.operation_date, v.issue_date) else coalesce(v.received_date, v.issue_date) end) < date '2026-10-01') then
    raise exception 'Frango · segunda tanda: una línea del libro de IVA cae en un trimestre presentado.';
  end if;
  -- Las dieciséis facturas, resueltas.
  select count(*) into v_n from _a40_fac f join public.supplier_invoice i on i.id = f.id join public.conta_respaldo_a40k8c_frango b on b.invoice_id = i.id and b.que = f.que
   where case f.que when 'venta' then i.status = 'descartada' and i.journal_entry_id is null else i.status = 'aprobada' and i.journal_entry_id = b.entry_id and i.supplier_id = case f.que when 'reparacion' then v_repara when 'comision' then v_vales else v_ficha end end;
  if v_n <> 16 then raise exception 'Frango · segunda tanda: quedan resueltas % de las 16 facturas.', v_n; end if;
  -- De antes del 01/10 solo se añaden los siete del renting, sin IVA.
  select count(distinct j.id), sum(l.debit) into v_n1, v_debe1 from public.journal_entry j join public.journal_line l on l.entry_id = j.id
   where j.company_id = v_e and j.status = 'validado' and j.entry_date < date '2026-10-01';
  if v_n1 - v_n0 <> 7 or v_debe1 - v_debe0 <> 2573.55 then raise exception 'Frango · segunda tanda: antes del 01/10 hay % asientos más (%), y eran 7 (2.573,55).', v_n1 - v_n0, v_debe1 - v_debe0; end if;
  -- LO QUE ESPERA. Apagada, la cola no saca nada de Frango. Encendida un momento (dentro de esta transacción: nadie más lo ve), saca los 29, una vez
  -- cada uno, y nada más: ni se pierde uno ni vuelve a salir lo que ya entró. Y se deja apagada.
  if exists (select 1 from public.conta_erp10_cola(50) q where q.company_id = v_e) then raise exception 'Frango · segunda tanda: con la salida apagada, la cola sigue sacando.'; end if;
  update public.conta_erp10_salida_empresa set encendida = true where company_id = v_e;
  if (select count(*) from public.conta_erp10_cola(50)) >= 50 then raise exception 'Frango · segunda tanda: la cola va llena con otras empresas y no se puede comprobar. Se repite luego.'; end if;
  select count(*), count(distinct q.entry_id), count(*) filter (where b.entry_id is null) into v_n, v_n1, v_fuera
    from public.conta_erp10_cola(50) q left join public.conta_respaldo_a40k8c_frango b on b.entry_id = q.entry_id where q.company_id = v_e;
  if v_n <> 29 or v_n1 <> 29 or v_fuera <> 0 then
    select string_agg(b.clave, ', ' order by b.clave) into v_txt from public.conta_respaldo_a40k8c_frango b
     where b.entry_id is not null and not exists (select 1 from public.conta_erp10_cola(50) q where q.entry_id = b.entry_id);
    raise exception 'Frango · segunda tanda: al encenderla saldrían % (% distintos, % que no son de aquí), y son 29. No saldrían: %.', v_n, v_n1, v_fuera, coalesce(v_txt, 'ninguno');
  end if;
  update public.conta_erp10_salida_empresa set encendida = false where company_id = v_e;
  if not exists (select 1 from public.conta_erp10_salida_empresa z join public.conta_respaldo_a40k8c_frango b on b.clave = 'salida'
                  where z.company_id = v_e and not z.encendida
                    and to_jsonb(z) - 'encendida' - 'cambiado_en' - 'cambiado_por_nombre' = b.antes - 'encendida' - 'cambiado_en' - 'cambiado_por_nombre') then
    raise exception 'Frango · segunda tanda: la salida no queda apagada o ha cambiado algo más.';
  end if;
  raise notice 'Frango · salida a ERP10 apagada: los 29 esperan y saldrían una vez cada uno.';
  raise notice 'Frango · segunda tanda: 29 asientos (renting 7, repetidas 4, compras que eran venta 2, ventas 7, Reino Unido 6, una reparación y 2 comisiones).';
end $$;

-- Lo que esos cambios dejan para el final (disparadores aplazados), aquí: así el ensayo también lo ve.
set constraints all immediate;
