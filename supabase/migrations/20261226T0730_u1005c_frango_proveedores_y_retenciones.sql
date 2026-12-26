-- supabase/migrations/20261226T0730_u1005c_frango_proveedores_y_retenciones.sql
--
-- FRANGO 2026 · BLOQUE 6: PROVEEDORES, RETENCIONES Y ALQUILER, lo que se puede sin papeles nuevos. Solo la empresa bd73d3ae-… (1557 en ERP10).
-- Julio, 23/12 16:22: lo que afecte a impuesto, solo con fecha del 4T; lo que no, en su fecha real. 26/12: «avanza al máximo que puedas de frango».
--
-- Qué hace: 6 asientos y el nombre de una cuenta.
--   1        01/01  Facturas de 2025 pagadas en 2026. El asiento 4/17 del 31/12/2025 puso a cero todos los proveedores, cruzando lo que se debía a unos con los asientos
--                   de cuadre que había en la 40000000 (3/2139, 4/8 y 4/11). Al pagarse en 2026 esas facturas, sus proveedores salen como si hubieran cobrado de más.
--                   17 pagos (9.123,41) casan AL CÉNTIMO con 15 facturas ya apuntadas en 2025 (el de Dixdal del 09/04, por 0,04 menos). Se devuelve a cada proveedor lo que se
--                   le debía, sin pasar de lo que le quitó el 4/17 (a Magoase, 728,31 de 1.305,48): 8.546,24, contra la 40000000, que es de donde salió.
--                   Y al revés, RGC Henares: su factura 2/25 (223,85) ya estaba pagada el 06/02/2025.
--                   Fuera, porque a cierre de 2025 no se les debía nada en libros: Restaurant Booking (152,95) y la gestoría anterior (541,96).
--                   2025 no se toca. El total de proveedores no cambia. Ni resultado, ni IVA.
--   2 a 4    20/04, 20/07 y 20/10  Las retenciones, a la cuenta contra la que se pagó su modelo: alquiler (115, 3 × 570,00) y profesionales (111, 120,00 y 90,00).
--   5        21/12  La factura de la gestoría 2026/1/3138, 333,06 + 69,94 de IVA = 403,00.
--   6        21/12  Sus ocho cobros (40,00 el 01/12 y 363,00 el 04/12), de la 55500000 a la gestoría. La factura queda pagada.
--   La 62100001 se llamaba «Renting de vehículos» y solo lleva el alquiler del local: se le pone su nombre. Los importes no cambian.
--
-- PARA, sin tocar nada, si los saldos no son los medidos el 26/12, si falta alguno de los pagos o si la factura ya está.
--
-- autorizo: 20261226T0730_u1005c_frango_proveedores_y_retenciones.sql (Julio, 23/12 16:22 y 26/12; 19/12 17:58: los hilos aplican solos).
-- destruye: update en supplier_invoice (una, de «en revisión» a «pagada») y en company_account (un nombre). Lo demás, asientos nuevos con su registro
-- (conta_respaldo_u1005c_frango, con la factura y la cuenta como estaban). Nada en el camino del pedido.
-- SIN VUELTA ATRÁS, a propósito: un asiento validado no se borra, y a los minutos está en ERP10. Uno mal puesto se deshace con otro asiento.

create table if not exists public.conta_respaldo_u1005c_frango (
  asiento   int primary key,
  que       text not null,
  entry_id  uuid,
  antes     jsonb,
  creado_en timestamptz not null default now()
);
comment on table public.conta_respaldo_u1005c_frango is
  'Frango 2026 · bloque 6, proveedores y retenciones (26/12): qué asiento es cada uno, y la factura y la cuenta como estaban. Se puede borrar cuando las cuentas de 2026 estén depositadas.';
alter table public.conta_respaldo_u1005c_frango enable row level security;
revoke all on public.conta_respaldo_u1005c_frango from public, anon, authenticated;

select pg_advisory_xact_lock(hashtextextended('conta_traer:bd73d3ae-2a43-4896-a70a-73f92b62c065', 0));

do $$
declare
  v_e       constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  v_fac     constant uuid := 'd448e97e-ddb8-4b3f-b4a9-887a5bd4e0a3';
  v_quien   constant text := 'Claude (encargo de Julio, 26/12)';
  -- Saldos de 2026 (debe menos haber).
  v_antes   constant text := '40000000 -217.00 · 40000119 5.33 · 40000127 168.94 · 40000163 257.14 · 40000167 729.95 · 40000174 2237.91 · 40000183 588.55 · 40000187 -1076.97 · 40000192 230.96 · 40000195 -562.65 · 47510000 1710.00 · 47510001 -199.68 · 47510015 -330.00 · 47510019 -1710.00 · 55500000 656.16';
  v_despues constant text := '40000000 8105.39 · 40000119 -722.98 · 40000127 0.00 · 40000163 -225.42 · 40000167 -676.28 · 40000174 479.55 · 40000183 170.55 · 40000187 -4342.73 · 40000192 -87.12 · 40000195 -338.80 · 41000002 0.00 · 47510000 0.00 · 47510001 -409.68 · 47510015 -120.00 · 47510019 0.00 · 55500000 253.16';
  v_c public.company; f public.supplier_invoice; v_txt text; v_n int; v_entry uuid; v_lineas jsonb; v_21 uuid; v_party uuid; r record;
begin
  select * into v_c from public.company where id = v_e;
  if v_c.id is null then raise notice 'Frango · proveedores: aquí no está la empresa: nada que hacer.'; return; end if;
  if exists (select 1 from public.conta_respaldo_u1005c_frango) then raise exception 'Frango · proveedores: ya está apuntado. No se toca nada.'; end if;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);

  -- LAS GUARDAS -------------------------------------------------------------------------------------------------------------------------------
  select string_agg(code || ' ' || s, ' · ' order by code) into v_txt from (
    select a.code, sum(l.debit - l.credit)::numeric(14,2) s from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado'
      join public.company_account a on a.id = l.company_account_id
     where e.company_id = v_e and e.entry_date >= date '2026-01-01'
       and a.code in ('40000000','40000119','40000127','40000163','40000167','40000174','40000183','40000187','40000192','40000195','41000002','47510000','47510001','47510015','47510019','55500000')
     group by 1) x;
  if v_txt is distinct from v_antes then raise exception 'Frango · proveedores: los saldos no son los del 26/12: %', v_txt; end if;

  -- Los pagos de 2026 y la factura de 2025 que paga cada uno: su asiento, su día, su cuenta y su importe. ------------------------------------
  create temp table _fr_pago (numero int primary key, dia date, cuenta text, importe numeric(14,2), factura text) on commit drop;
  insert into _fr_pago values
    (302, '2026-02-09', '40000119', 646.14, 'A-10136'),
    (439, '2026-04-02', '40000119', 659.34, 'A-12502'),
    (224, '2026-01-07', '40000127', 168.94, 'INV-36378'),
    (234, '2026-01-12', '40000163', 482.56, '25064229'),
    (236, '2026-01-12', '40000167', 667.23, 'FV25-016284 y FV25-017021'),
    (260, '2026-01-22', '40000167', 403.81, 'FV25-018280'),
    (312, '2026-02-12', '40000167', 335.19, 'FV25-018910'),
    (325, '2026-02-20', '40000174', 586.00, 'MT 25182, primer pago'),
    (333, '2026-02-24', '40000174', 586.00, 'MT 25182, segundo pago'),
    (378, '2026-03-11', '40000174', 586.36, 'MT 25182, último pago'),
    (270, '2026-01-29', '40000183', 416.00, '25035726'),
    (271, '2026-01-29', '40000183', 2.00, '25035726, el resto'),
    (230, '2026-01-08', '40000187', 834.75, '2252591'),
    (301, '2026-02-09', '40000187', 704.16, '2252983'),
    (389, '2026-03-17', '40000187', 796.65, '2253368'),
    (455, '2026-04-09', '40000187', 930.20, '2253817'),
    (257, '2026-01-20', '40000192', 318.08, '25/3789');
  select count(*) into v_n from _fr_pago p join public.journal_entry e on e.company_id = v_e and e.status = 'validado' and e.series = 3 and e.number = p.numero and e.entry_date = p.dia
    join public.journal_line l on l.entry_id = e.id and l.debit = p.importe join public.company_account a on a.id = l.company_account_id and a.code = p.cuenta;
  if v_n <> 17 or (select sum(importe) from _fr_pago) <> 9123.41 then raise exception 'Frango · proveedores: de los 17 pagos encuentro % (%).', v_n, (select sum(importe) from _fr_pago); end if;
  -- Y que cada una de esas facturas sigue apuntada en 2025, en su cuenta. (La 25/3789 está dos veces en 2025, 2/485 y 2/486: 2025 no se toca.)
  select count(*) into v_n from (values ('40000119', 'A-10136', 646.14), ('40000119', 'A-12502', 659.34), ('40000127', 'INV-36378', 168.94),
      ('40000163', '25064229', 482.56), ('40000167', '016284', 355.65), ('40000167', '017021', 311.58), ('40000167', '018280', 403.81), ('40000167', '018910', 335.19), ('40000174', '25182', 1758.36),
      ('40000183', '25035726', 418.00), ('40000187', '2252591', 834.75), ('40000187', '2252983', 704.16), ('40000187', '2253368', 796.65), ('40000187', '2253817', 930.24),
      ('40000192', '25/3789', 318.08)) x(cuenta, numero, importe)
   where case when x.numero = '25/3789' then 2 else 1 end = (select count(*) from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado' and e.company_id = v_e and e.entry_date between date '2025-01-01' and date '2025-12-31'
                join public.company_account a on a.id = l.company_account_id and a.code = x.cuenta where l.credit = x.importe and position(x.numero in coalesce(e.concept, '') || ' ' || coalesce(l.concept, '')) > 0);
  if v_n <> 15 then raise exception 'Frango · proveedores: de las 15 facturas de 2025 encuentro % en su cuenta.', v_n; end if;

  -- La factura de la gestoría: como se midió, y en ningún asiento.
  select * into f from public.supplier_invoice where id = v_fac for update;
  if f.id is null or f.company_id is distinct from v_e or f.status <> 'en_revision' or f.invoice_number <> '2026/1/3138' or f.invoice_date <> date '2026-12-21' or f.grand_total <> 403 or f.tax_base_total <> 333.06
     or f.tax_total <> 69.94 or f.journal_entry_id is not null
     or (select count(*) from public.supplier_invoice i where i.account_id = v_c.account_id and i.supplier_id = f.supplier_id and i.number_key = f.number_key and i.status <> 'descartada') <> 1
     or exists (select 1 from public.supplier_invoice_payment p where p.invoice_id = v_fac)
     or exists (select 1 from public.journal_entry j left join public.journal_line l on l.entry_id = j.id where j.company_id = v_e and j.status <> 'anulado' and j.entry_date >= date '2026-10-01'
                 and (j.source_id = v_fac or j.concept like '%2026/1/3138%' or j.document_ref like '%2026/1/3138%' or l.concept like '%2026/1/3138%')) then
    raise exception 'Frango · proveedores: la factura de la gestoría no es la medida, o ya está.';
  end if;
  select count(*) into v_n from public.journal_entry e join public.journal_line l on l.entry_id = e.id join public.company_account a on a.id = l.company_account_id and a.code = '55500000'
   where e.company_id = v_e and e.status = 'validado' and e.series = 3 and (e.number, l.debit) in ((3373, 40.00), (3398, 217.80), (3399, 24.20), (3400, 24.20), (3401, 24.20), (3402, 24.20), (3403, 24.20), (3404, 24.20));
  if v_n <> 8 then raise exception 'Frango · proveedores: de los 8 cobros de la gestoría encuentro %.', v_n; end if;
  select pr.party_id into v_party from public.party_role pr where pr.account_id = v_c.account_id and pr.role = 'supplier' and pr.supplier_id = f.supplier_id limit 1;
  select t.id into v_21 from public.tax_rate t where t.tax_system = 'iva' and t.code like 'iva\_%' and t.rate = 21 and t.valid_to is null and t.is_system limit 1;
  if v_party is null or v_21 is null then raise exception 'Frango · proveedores: falta la ficha de la gestoría o el IVA del 21 %%.'; end if;

  insert into public.conta_respaldo_u1005c_frango (asiento, que, antes)
  select 7, 'Nombre de la 62100001', to_jsonb(a) from public.company_account a where a.company_id = v_e and a.code = '62100001' and a.name = 'Renting de vehículos';
  if not found then raise exception 'Frango · proveedores: la 62100001 ya no se llama como el 26/12.'; end if;

  -- LOS ASIENTOS -------------------------------------------------------------------------------------------------------------------------------
  create temp table _fr_cab (n int primary key, fecha date, concepto text, porque text) on commit drop;
  insert into _fr_cab values
    (1, '2026-01-01', 'Facturas de 2025 que se pagaron en 2026', 'El cierre de 2025 (4/17) puso a cero los proveedores cruzando lo que se les debía con los asientos de cuadre de la 40000000 (3/2139, 4/8 y 4/11). 17 pagos de enero a abril de 2026 (9.123,41) son de facturas ya apuntadas en 2025: se devuelve a cada proveedor lo que se le debía, hasta lo que le quitó el 4/17 (8.546,24). Y la 2/25 de RGC Henares (223,85), apuntada en 2026, se pagó el 06/02/2025.'),
    (2, '2026-04-20', 'Retenciones del 1T, a la cuenta con la que se pagaron', 'El 115 (570,00, 3/1236) y el 111 (1.535,85, 3/1235, con 120,00 de profesionales) se cargaron en otra cuenta que la de sus retenciones.'),
    (3, '2026-07-20', 'Retenciones del 2T, a la cuenta con la que se pagaron', 'El 115 (570,00, 3/2916) y el 111 (1.674,59, 3/2175, con 90,00 de profesionales) se cargaron en otra cuenta que la de sus retenciones.'),
    (4, '2026-10-20', 'Retenciones del 3T, a la cuenta con la que se pagaron', 'El 115 (570,00, 3/3215) se cargó en otra cuenta que la de sus retenciones.'),
    (6, '2026-12-21', 'Cobros de la gestoría, a su factura 2026/1/3138', 'Ocho cobros sin factura (3/3373 del 01/12, 40,00; 3/3398 a 3/3404 del 04/12, 363,00) suman los 403,00 de la factura.');
  create temp table _fr_lin (n int, o int, cuenta text, debe numeric(14,2), haber numeric(14,2), concepto text, modelo text, periodo text) on commit drop;
  insert into _fr_lin (n, o, cuenta, debe, haber, concepto)
    select 1, (row_number() over (order by p.cuenta, p.dia, p.numero))::int, p.cuenta, 0, p.importe, 'Factura de 2025 ' || p.factura || ', pagada el ' || to_char(p.dia, 'DD/MM/YYYY') from _fr_pago p where p.cuenta <> '40000119';
  insert into _fr_lin values
    (1, 90, '40000119', 0, 728.31, 'Lo que se debía al cierre de 2025; facturas A-10136 y A-12502, pagadas el 09/02 y el 02/04/2026', null, null),
    (1, 91, '40000195', 223.85, 0, 'Factura 2/25, pagada el 06/02/2025', null, null),
    (1, 92, '40000000', 8322.39, 0, 'Asientos de cuadre de 2025 (3/2139, 4/8 y 4/11), sin documento', null, null),
    (2, 1, '47510019', 570.00, 0, 'Retenciones del alquiler, enero a marzo', '115', '2026-1T'),
    (2, 2, '47510000', 0, 570.00, 'Modelo 115 del 1T (3/1236)', '115', '2026-1T'),
    (2, 3, '47510015', 120.00, 0, 'Retenciones de profesionales, marzo', '111', '2026-1T'),
    (2, 4, '47510001', 0, 120.00, 'Modelo 111 del 1T (3/1235)', '111', '2026-1T'),
    (3, 1, '47510019', 570.00, 0, 'Retenciones del alquiler, abril a junio', '115', '2026-2T'),
    (3, 2, '47510000', 0, 570.00, 'Modelo 115 del 2T (3/2916)', '115', '2026-2T'),
    (3, 3, '47510015', 90.00, 0, 'Retenciones de profesionales, junio', '111', '2026-2T'),
    (3, 4, '47510001', 0, 90.00, 'Modelo 111 del 2T (3/2175)', '111', '2026-2T'),
    (4, 1, '47510019', 570.00, 0, 'Retenciones del alquiler, julio a septiembre', '115', '2026-3T'),
    (4, 2, '47510000', 0, 570.00, 'Modelo 115 del 3T (3/3215)', '115', '2026-3T'),
    (6, 1, '41000002', 403.00, 0, 'Factura 2026/1/3138', null, null),
    (6, 2, '55500000', 0, 403.00, 'Cobros del 01/12 y el 04/12', null, null);

  -- A ningún proveedor se le devuelve más de lo que le quitó el 4/17.
  if exists (select 1 from (select cuenta, sum(haber - debe) x from _fr_lin where n = 1 group by cuenta) d
              where d.x is distinct from least(d.x, coalesce((select sum(l.debit - l.credit) from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado'
                     and e.company_id = v_e and e.series = 4 and e.number = 17 and e.entry_date = date '2025-12-31' join public.company_account a on a.id = l.company_account_id and a.code = d.cuenta), 0))
                and d.x > 0) then
    raise exception 'Frango · proveedores: se devolvería más de lo que quitó el cierre de 2025.';
  end if;

  -- 5 · La factura de la gestoría.
  insert into public.conta_respaldo_u1005c_frango (asiento, que, antes) values (5, 'Factura de la gestoría 2026/1/3138', to_jsonb(f));
  update public.supplier_invoice set status = 'aprobada', approved_at = now(), approved_by = null, approved_by_name = v_quien, updated_at = now() where id = v_fac;
  v_lineas := jsonb_build_array(
    jsonb_build_object('cuenta', '62300000', 'debe', 333.06, 'haber', 0, 'comun', true, 'documento', '2026/1/3138'),
    jsonb_build_object('cuenta', '47200021', 'debe', 69.94, 'haber', 0, 'comun', true, 'documento', '2026/1/3138',
      'iva', jsonb_build_object('tipo_id', v_21, 'base', 333.06, 'libro', 'received', 'deducible', 'yes', 'facturas', 1)),
    jsonb_build_object('cuenta', '41000002', 'debe', 0, 'haber', 403.00, 'comun', true, 'documento', '2026/1/3138', 'tercero_id', v_party));
  v_entry := (public._journal_entry_proponer(v_e, jsonb_build_object('series', 2, 'fecha', f.invoice_date, 'concepto', 'Factura de la gestoría · 2026/1/3138', 'source_type', 'supplier_invoice', 'source_id', v_fac,
      'confianza', 'seguro', 'porque', 'La gestoría de noviembre. No estaba en Cegid ni en Sumied.', 'razones', '[]'::jsonb, 'party_id', v_party, 'documento', '2026/1/3138'),
    v_lineas, null, v_quien, null) ->> 'id')::uuid;
  if v_entry is null then raise exception 'Frango · proveedores: el asiento de la factura no ha salido.'; end if;
  perform public._journal_entry_validar(v_entry, v_quien);
  update public.conta_respaldo_u1005c_frango set entry_id = v_entry where asiento = 5;

  for r in select * from _fr_cab order by n loop
    select jsonb_agg(jsonb_build_object('cuenta', cuenta, 'debe', debe, 'haber', haber, 'comun', true, 'concepto', concepto)
             || case when modelo is null then '{}'::jsonb else jsonb_build_object('retencion', jsonb_build_object('modelo', modelo, 'periodo', periodo)) end order by o) into v_lineas from _fr_lin where n = r.n;
    v_entry := (public._journal_entry_proponer(v_e,
      jsonb_build_object('fecha', r.fecha, 'series', 4, 'concepto', r.concepto, 'source_type', 'manual', 'confianza', 'seguro', 'porque', r.porque,
        'razones', jsonb_build_array(jsonb_build_object('decision', 'Encargo de Julio: contabilidad de Frango 2026', 'porque', 'Casado por proveedor, importe y fecha con lo que ya estaba apuntado. No toca resultado ni IVA.'))),
      v_lineas, '{}'::jsonb, v_quien, null) ->> 'id')::uuid;
    if v_entry is null then raise exception 'Frango · proveedores: el asiento % no ha salido.', r.n; end if;
    perform public._journal_entry_validar(v_entry, v_quien);
    insert into public.conta_respaldo_u1005c_frango (asiento, que, entry_id) values (r.n, r.concepto, v_entry);
  end loop;

  -- La factura, pagada, con el asiento de sus cobros. v_entry es el 6, el último.
  insert into public.supplier_invoice_payment (account_id, company_id, invoice_id, paid_on, amount, method, note, entry_id, created_by_name)
  values (v_c.account_id, v_e, v_fac, date '2026-12-21', 403, 'direct_debit', 'Cobrada antes de emitirse: 40,00 el 01/12 y 363,00 el 04/12', v_entry, v_quien);
  update public.supplier_invoice set status = 'pagada', paid_at = date '2026-12-21', paid_method = 'direct_debit', payment_method = 'direct_debit', paid_by_name = v_quien, payment_entry_id = v_entry, updated_at = now()
   where id = v_fac;
  insert into public.supplier_invoice_payment_log (account_id, invoice_id, action, paid_at, paid_method, actor_name) values (v_c.account_id, v_fac, 'paid', date '2026-12-21', 'direct_debit', v_quien);

  update public.company_account set name = 'Alquiler del local', updated_at = now() where company_id = v_e and code = '62100001';

  -- LO QUE HA SALIDO ----------------------------------------------------------------------------------------------------------------------------
  select string_agg(code || ' ' || s, ' · ' order by code) into v_txt from (
    select a.code, sum(l.debit - l.credit)::numeric(14,2) s from public.journal_line l join public.journal_entry e on e.id = l.entry_id and e.status = 'validado'
      join public.company_account a on a.id = l.company_account_id
     where e.company_id = v_e and e.entry_date >= date '2026-01-01'
       and a.code in ('40000000','40000119','40000127','40000163','40000167','40000174','40000183','40000187','40000192','40000195','41000002','47510000','47510001','47510015','47510019','55500000')
     group by 1) x;
  if v_txt is distinct from v_despues then raise exception 'Frango · proveedores: los saldos quedan en %', v_txt; end if;
  if exists (select 1 from public.conta_respaldo_u1005c_frango b join public.journal_entry e on e.id = b.entry_id join public.journal_line l on l.entry_id = e.id
               join public.company_account a on a.id = l.company_account_id where b.asiento <> 5 and (a.code ~ '^[67]' or a.code ~ '^47[27]' or l.vat_book is not null)) then
    raise exception 'Frango · proveedores: hay gasto o IVA fuera de la factura.';
  end if;
  select count(*) into v_n from public.supplier_invoice i where i.id = v_fac and i.status = 'pagada' and i.journal_entry_id = (select entry_id from public.conta_respaldo_u1005c_frango where asiento = 5);
  if v_n <> 1 then raise exception 'Frango · proveedores: la factura no queda pagada con su asiento.'; end if;
  -- Todos saldrían a ERP10, sin nada que los pare.
  select count(*) into v_n from public.conta_respaldo_u1005c_frango b
    join (select p ->> 'entry_id' as id from jsonb_array_elements(public.conta_erp10_por_salir(v_e, date '2026-12-01') -> 'partidas') p where (p ->> 'sale')::boolean) s on s.id = b.entry_id::text;
  if v_n <> 6 then raise exception 'Frango · proveedores: saldrían a ERP10 % asientos y no 6.', v_n; end if;
  raise notice 'Frango · proveedores: 6 asientos. Facturas de 2025 pagadas en 2026: 8.546,24. Retenciones: 1.920,00. Gestoría: 403,00.';
end $$;

set constraints all immediate;
